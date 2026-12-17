/** Lo que ejecuta Netlify en cada despliegue: base de datos, web y páginas legales. */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const run = (args: string) => execFileSync('npm', args.split(' '), { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });

// Solo el despliegue de producción toca la base de datos; las vistas previas, nunca.
if (process.env.CONTEXT === 'production') {
  if (!process.env.DATABASE_URL) throw new Error('Falta la variable DATABASE_URL en Netlify (ver apps/cloud/README.md)');
  // Neon pide hacer las migraciones por la conexión directa: la misma dirección sin «-pooler».
  const pooled = process.env.DATABASE_URL;
  process.env.DATABASE_URL = pooled.replace(/-pooler(?=\.[^/]*neon\.tech)/, '');
  run('exec -w @estante/cloud -- tsx scripts/migrate.ts');
  process.env.DATABASE_URL = pooled;
}

const { LEGAL_OWNER, LEGAL_EMAIL, LEGAL_NIF, LEGAL_ADDRESS, LEGAL_PHONE, LEGAL_DB_REGION, LEGAL_MAIL_PROVIDER, URL: SITE } = process.env;
const missing = Object.entries({ LEGAL_OWNER, LEGAL_EMAIL, LEGAL_NIF }).flatMap(([k, v]) => (v ? [] : [k]));
const legal = missing.length === 0;

// Activa en la web la portada, el aviso de cookies y los enlaces legales (apps/web/src/lib/site.ts).
process.env.VITE_PUBLIC_SITE = 'true';
process.env.VITE_LEGAL_PAGES = String(legal);
run('run build -w @estante/web');

// Título y descripción para los buscadores y al compartir el enlace.
const index = `${root}apps/web/dist/index.html`;
const title = 'Estante: guarda y ordena tus marcadores';
const description = 'Un sitio para tus marcadores, con carpetas, etiquetas, notas y extensión para Chrome, Edge y Firefox. Gratis y sin anuncios.';
writeFileSync(
  index,
  readFileSync(index, 'utf8').replace(
    '<title>Estante</title>',
    `<title>${title}</title>
    <meta name="description" content="${description}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:type" content="website" />${SITE ? `\n    <meta property="og:image" content="${SITE}/icons/icon-512.png" />` : ''}`,
  ),
);

if (legal) {
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const read = (name: string) => readFileSync(`${root}apps/cloud/legal/${name}.html`, 'utf8');
  const values: Record<string, string> = {
    RESPONSABLE: LEGAL_OWNER!,
    CONTACTO: LEGAL_EMAIL!,
    NIF: LEGAL_NIF!,
    DOMICILIO: LEGAL_ADDRESS ?? '',
    TELEFONO: LEGAL_PHONE ?? '',
    SITIO: SITE || 'esta web',
    REGION: LEGAL_DB_REGION || 'Estados Unidos',
    CORREO: LEGAL_MAIL_PROVIDER || 'el proveedor de correo que usamos para los avisos',
  };
  const pages = { 'aviso-legal': 'Aviso legal', privacidad: 'Política de privacidad', cookies: 'Política de cookies', terminos: 'Términos de uso' };
  const layout = read('_plantilla');
  for (const [page, title] of Object.entries(pages)) {
    const html = layout
      .replace('{{TITULO}}', title)
      .replace('{{CONTENIDO}}', () => read(page))
      // Trozos opcionales: <!--DATO-->…<!--/DATO--> desaparece si no hay dato.
      .replace(/<!--(\w+)-->(.*?)<!--\/\1-->/gs, (_, key: string, text: string) => (values[key] ? text : ''))
      .replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
        if (!(key in values)) throw new Error(`Falta el dato ${key} en ${page}.html`);
        return esc(values[key]!);
      });
    writeFileSync(`${root}apps/web/dist/${page}.html`, html);
  }
  console.log('Páginas legales generadas');
  if (!LEGAL_ADDRESS) console.warn('AVISO: falta LEGAL_ADDRESS. La LSSI pide también el domicilio en el aviso legal.');
} else {
  console.warn(`AVISO: sin páginas legales, faltan ${missing.join(', ')}. No abras el registro así.`);
}
