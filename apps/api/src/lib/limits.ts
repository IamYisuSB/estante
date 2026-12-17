/** Topes por cuenta, para instancias abiertas a cualquiera (Ajustes → General). 0 = sin límite. */
import { eq, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { db } from '../db/index.js';
import { bookmarks, folders, highlights } from '../db/schema.js';
import { hit } from './rate-limit.js';
import { getSettings } from './settings.js';

/** Resaltados que caben por cada marcador permitido (de media). */
const HIGHLIGHTS_PER_BOOKMARK = 5;
const FETCH_WINDOW_MS = 15 * 60 * 1000;
const FETCH_MAX = 300;

const KINDS = {
  bookmarks: { table: bookmarks, label: 'marcadores (contando la papelera)' },
  folders: { table: folders, label: 'carpetas' },
  highlights: { table: highlights, label: 'resaltados' },
} as const;
type Kind = keyof typeof KINDS;

/**
 * Topes de una cuenta (null = sin límite). Todo lo demás pregunta aquí: hoy son iguales para todo el
 * mundo, y si algún día hay planes distintos, este es el único sitio que cambia.
 */
export async function limitsOf(_userId: string): Promise<Record<Kind, number> | null> {
  const { maxBookmarksPerUser: max } = await getSettings();
  return max ? { bookmarks: max, folders: max, highlights: max * HIGHLIGHTS_PER_BOOKMARK } : null;
}

async function countOf(userId: string, kind: Kind) {
  const { table } = KINDS[kind];
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(table).where(eq(table.userId, userId));
  return row!.n;
}

/** Lo que lleva gastado la cuenta, para enseñarlo en Ajustes. `limits` es null si no hay topes. */
export async function usageOf(userId: string) {
  const limits = await limitsOf(userId);
  const used = {
    bookmarks: await countOf(userId, 'bookmarks'),
    folders: await countOf(userId, 'folders'),
    highlights: await countOf(userId, 'highlights'),
  };
  return { used, limits };
}

/** Lanza 403 si la cuenta no tiene sitio para `adding` elementos más. */
export async function assertRoom(userId: string, kind: Kind, adding = 1) {
  if (adding < 1) return;
  const limits = await limitsOf(userId);
  if (limits && (await countOf(userId, kind)) + adding > limits[kind]) {
    throw new HTTPException(403, {
      message: `Has llegado al límite de ${limits[kind]} ${KINDS[kind].label} de tu cuenta`,
    });
  }
}

/** Con topes activos, limita también cuántas páginas puede hacer descargar una cuenta. */
export async function assertFetchAllowed(userId: string) {
  if (!(await limitsOf(userId))) return;
  if ((await hit(`fetch:${userId}`, FETCH_WINDOW_MS)) > FETCH_MAX) {
    throw new HTTPException(429, { message: 'Vas muy rápido. Prueba dentro de unos minutos.' });
  }
}
