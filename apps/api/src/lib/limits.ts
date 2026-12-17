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
  bookmarks: { table: bookmarks, label: 'marcadores (contando la papelera)', factor: 1 },
  folders: { table: folders, label: 'carpetas', factor: 1 },
  highlights: { table: highlights, label: 'resaltados', factor: HIGHLIGHTS_PER_BOOKMARK },
} as const;

/** Lanza 403 si la cuenta no tiene sitio para `adding` elementos más. */
export async function assertRoom(userId: string, kind: keyof typeof KINDS, adding = 1) {
  const { maxBookmarksPerUser } = await getSettings();
  if (!maxBookmarksPerUser || adding < 1) return;
  const { table, label, factor } = KINDS[kind];
  const max = maxBookmarksPerUser * factor;
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(table).where(eq(table.userId, userId));
  if (row!.n + adding > max) {
    throw new HTTPException(403, { message: `Has llegado al límite de ${max} ${label} de tu cuenta` });
  }
}

/** Con topes activos, limita también cuántas páginas puede hacer descargar una cuenta. */
export async function assertFetchAllowed(userId: string) {
  if (!(await getSettings()).maxBookmarksPerUser) return;
  if ((await hit(`fetch:${userId}`, FETCH_WINDOW_MS)) > FETCH_MAX) {
    throw new HTTPException(429, { message: 'Vas muy rápido. Prueba dentro de unos minutos.' });
  }
}
