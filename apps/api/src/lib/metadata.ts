import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

export type PageMetadata = {
  title?: string;
  description?: string;
  imageUrl?: string;
  faviconUrl?: string;
};

const MAX_BYTES = 512 * 1024;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 8000;

// Rangos privados / locales: el servidor no debe pedir páginas de su propia red.
const blocked = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv4');
}
blocked.addAddress('::1', 'ipv6');
blocked.addSubnet('fc00::', 7, 'ipv6');
blocked.addSubnet('fe80::', 10, 'ipv6');

async function assertPublicHost(hostname: string) {
  const host = hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host) ? [{ address: host, family: isIP(host) }] : await lookup(host, { all: true });
  for (const { address, family } of addresses) {
    if (blocked.check(address, family === 6 ? 'ipv6' : 'ipv4')) {
      throw new Error(`Host no permitido: ${hostname}`);
    }
  }
}

/** Normaliza una URL introducida por el usuario. Lanza si no es http(s). */
export function normalizeUrl(input: string) {
  const raw = input.trim();
  const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Solo se admiten enlaces http y https');
  }
  return url;
}

export const domainOf = (url: URL) => url.hostname.replace(/^www\./, '');

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  middot: '·', bull: '•', ndash: '–', mdash: '—', hellip: '…', laquo: '«', raquo: '»',
  lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„',
  copy: '©', reg: '®', trade: '™', euro: '€', pound: '£', deg: '°', times: '×', iexcl: '¡', iquest: '¿',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', uuml: 'ü', ccedil: 'ç',
  Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', Uuml: 'Ü', Ccedil: 'Ç',
};
function decode(s: string) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name] ?? ENTITIES[name.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}

function attr(tag: string, name: string) {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? (m[2] ?? m[3] ?? m[4]) : undefined;
}

function parseHtml(html: string, base: URL): PageMetadata {
  const metas = new Map<string, string>();
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const key = (attr(tag, 'property') ?? attr(tag, 'name'))?.toLowerCase();
    const content = attr(tag, 'content');
    if (key && content && !metas.has(key)) metas.set(key, decode(content));
  }

  let favicon: string | undefined;
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = attr(tag, 'rel')?.toLowerCase() ?? '';
    const href = attr(tag, 'href');
    if (!href || !/\bicon\b/.test(rel)) continue;
    favicon = href;
    if (rel === 'icon' || rel === 'shortcut icon') break;
  }

  const abs = (u?: string) => {
    if (!u) return undefined;
    try {
      return new URL(decode(u), base).toString();
    } catch {
      return undefined;
    }
  };

  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  return {
    title: metas.get('og:title') ?? (titleTag ? decode(titleTag) : undefined),
    description: metas.get('og:description') ?? metas.get('description'),
    imageUrl: abs(metas.get('og:image') ?? metas.get('twitter:image')),
    faviconUrl: abs(favicon) ?? new URL('/favicon.ico', base).toString(),
  };
}

/** Descarga la página (siguiendo redirecciones de forma segura) y extrae título, descripción e imágenes. */
export async function fetchMetadata(input: string): Promise<PageMetadata> {
  let url = new URL(input);
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    await assertPublicHost(url.hostname);
    const res = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        'user-agent': 'Mozilla/5.0 (compatible; EstanteBot/1.0)',
        accept: 'text/html,application/xhtml+xml',
      },
    });

    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      url = new URL(res.headers.get('location')!, url);
      await res.body?.cancel();
      continue;
    }
    if (!res.ok || !res.headers.get('content-type')?.includes('html')) {
      await res.body?.cancel();
      return { faviconUrl: new URL('/favicon.ico', url).toString() };
    }

    // Leer como mucho MAX_BYTES: el <head> está al principio.
    const reader = res.body!.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (size < MAX_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.length;
    }
    await reader.cancel();
    const html = new TextDecoder().decode(Buffer.concat(chunks));
    return parseHtml(html, url);
  }
  throw new Error('Demasiadas redirecciones');
}
