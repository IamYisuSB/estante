import { and, eq, inArray, sql, isNull } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { db, type Tx } from '../db/index.js';
import { bookmarks, bookmarkTags, folders, highlights, tags } from '../db/schema.js';
import { background } from './background.js';
import { fetchMetadata } from './metadata.js';

type DbLike = typeof db | Tx;

/**
 * Huella corta de una URL guardada: 12 primeros caracteres del SHA-256 en base64url. La extensión calcula la
 * misma (apps/extension/lib/saved.ts). Se hace en la base de datos para no traer todas las direcciones.
 */
export const savedKey = sql<string>`translate(left(encode(sha256(convert_to(${bookmarks.url}, 'UTF8')), 'base64'), 12), '+/', '-_')`;

export const normalizeTag = (name: string) => name.trim().replace(/^#/, '').toLowerCase().replace(/\s+/g, '-');

/** Clave para comparar etiquetas sin tildes ni mayúsculas: "Tipografía" y "tipografia" son la misma. */
export const tagKey = (name: string) => normalizeTag(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Comprueba que la carpeta existe y es del usuario. */
export async function assertFolder(userId: string, folderId: string, tx: DbLike = db) {
  const [row] = await tx
    .select({ id: folders.id })
    .from(folders)
    .where(and(eq(folders.id, folderId), eq(folders.userId, userId)))
    .limit(1);
  if (!row) throw new HTTPException(404, { message: 'Carpeta no encontrada' });
}

/** Sustituye las etiquetas de un marcador, creando las que no existan. */
export async function setBookmarkTags(tx: DbLike, userId: string, bookmarkId: string, names: string[]) {
  await tx.delete(bookmarkTags).where(eq(bookmarkTags.bookmarkId, bookmarkId));
  const wanted = names.map(normalizeTag).filter(Boolean);
  if (wanted.length === 0) return;

  // Reutilizar la etiqueta existente si solo cambia en tildes o mayúsculas.
  // Si ya hay varias variantes (p. ej. "tipografía" y "tipografia"), gana la más usada.
  const existing = await tx
    .select({ name: tags.name })
    .from(tags)
    .leftJoin(bookmarkTags, eq(bookmarkTags.tagId, tags.id))
    .where(eq(tags.userId, userId))
    .groupBy(tags.id)
    .orderBy(sql`count(${bookmarkTags.bookmarkId}) desc`, tags.createdAt);
  const byKey = new Map<string, string>();
  for (const t of existing) if (!byKey.has(tagKey(t.name))) byKey.set(tagKey(t.name), t.name);
  const picked = new Map<string, string>();
  for (const n of wanted) {
    const key = tagKey(n);
    if (!picked.has(key)) picked.set(key, byKey.get(key) ?? n);
  }
  const clean = [...picked.values()];

  await tx
    .insert(tags)
    .values(clean.map((name) => ({ userId, name })))
    .onConflictDoNothing();
  const rows = await tx
    .select({ id: tags.id })
    .from(tags)
    .where(and(eq(tags.userId, userId), inArray(tags.name, clean)));
  await tx.insert(bookmarkTags).values(rows.map((t) => ({ bookmarkId, tagId: t.id })));
}

/** Columnas públicas de un marcador (sin el vector de búsqueda). */
export const bookmarkColumns = {
  id: bookmarks.id,
  folderId: bookmarks.folderId,
  url: bookmarks.url,
  domain: bookmarks.domain,
  title: bookmarks.title,
  description: bookmarks.description,
  faviconUrl: bookmarks.faviconUrl,
  imageUrl: bookmarks.imageUrl,
  note: bookmarks.note,
  archivedAt: bookmarks.archivedAt,
  deletedAt: bookmarks.deletedAt,
  lastVisitedAt: bookmarks.lastVisitedAt,
  visitCount: bookmarks.visitCount,
  createdAt: bookmarks.createdAt,
  updatedAt: bookmarks.updatedAt,
};

type BookmarkRow = { id: string } & Record<string, unknown>;

/** Añade `tags` y `highlightCount` a una lista de marcadores con dos consultas. */
export async function withTagsAndCounts<T extends BookmarkRow>(rows: T[]) {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);

  const tagRows = await db
    .select({ bookmarkId: bookmarkTags.bookmarkId, name: tags.name })
    .from(bookmarkTags)
    .innerJoin(tags, eq(tags.id, bookmarkTags.tagId))
    .where(inArray(bookmarkTags.bookmarkId, ids))
    .orderBy(tags.name);

  const countRows = await db
    .select({ bookmarkId: highlights.bookmarkId, count: sql<number>`count(*)::int` })
    .from(highlights)
    .where(inArray(highlights.bookmarkId, ids))
    .groupBy(highlights.bookmarkId);

  const tagMap = new Map<string, string[]>();
  for (const t of tagRows) tagMap.set(t.bookmarkId, [...(tagMap.get(t.bookmarkId) ?? []), t.name]);
  const countMap = new Map(countRows.map((c) => [c.bookmarkId, c.count]));

  return rows.map((r) => ({ ...r, tags: tagMap.get(r.id) ?? [], highlightCount: countMap.get(r.id) ?? 0 }));
}

/** Marcador completo, con etiquetas y resaltados. */
export async function getBookmarkDetail(userId: string, id: string) {
  const [row] = await db
    .select(bookmarkColumns)
    .from(bookmarks)
    .where(and(eq(bookmarks.id, id), eq(bookmarks.userId, userId)))
    .limit(1);
  if (!row) throw new HTTPException(404, { message: 'Marcador no encontrado' });

  const [withTags] = await withTagsAndCounts([row]);
  const hl = await db
    .select({ id: highlights.id, text: highlights.text, createdAt: highlights.createdAt })
    .from(highlights)
    .where(eq(highlights.bookmarkId, id))
    .orderBy(highlights.createdAt);
  return { ...withTags!, highlights: hl };
}

/**
 * Descarga título, descripción, imagen y favicon de la página.
 * `overwriteTitle` = false respeta el título que mandó la extensión.
 */
export async function refreshMetadata(id: string, url: string, overwriteTitle: boolean) {
  const meta = await fetchMetadata(url);
  await db
    .update(bookmarks)
    .set({
      ...(overwriteTitle && meta.title ? { title: meta.title } : {}),
      description: meta.description ?? null,
      imageUrl: meta.imageUrl ?? null,
      faviconUrl: meta.faviconUrl ?? null,
      metadataFetchedAt: new Date(),
    })
    .where(eq(bookmarks.id, id));
}

/** Igual que refreshMetadata pero sin esperar ni romper si falla. */
export function refreshMetadataInBackground(id: string, url: string, overwriteTitle: boolean) {
  background(
    () => refreshMetadata(id, url, overwriteTitle),
    (err) => console.warn(`[metadata] ${url}: ${err instanceof Error ? err.message : err}`),
  );
}

/** SQL con los ids de una carpeta y todas sus subcarpetas. */
export const folderSubtree = (userId: string, folderId: string) => sql`(
  with recursive sub as (
    select id from ${folders} where id = ${folderId} and user_id = ${userId}
    union all
    select f.id from ${folders} f join sub on f.parent_id = sub.id
  ) select id from sub
)`;

/**
 * Anota una visita. Las recargas seguidas (menos de 5 minutos) actualizan la fecha
 * pero no suman otra visita.
 */
export async function registerVisit(userId: string, where: { id: string } | { url: string }) {
  const [row] = await db
    .update(bookmarks)
    .set({
      lastVisitedAt: sql`now()`,
      visitCount: sql`${bookmarks.visitCount} + case
        when ${bookmarks.lastVisitedAt} is null or ${bookmarks.lastVisitedAt} < now() - interval '5 minutes' then 1
        else 0 end`,
    })
    .where(
      and(
        eq(bookmarks.userId, userId),
        isNull(bookmarks.deletedAt),
        'id' in where ? eq(bookmarks.id, where.id) : eq(bookmarks.url, where.url),
      ),
    )
    .returning({ id: bookmarks.id, lastVisitedAt: bookmarks.lastVisitedAt, visitCount: bookmarks.visitCount });
  return row ?? null;
}

export const TRASH_DAYS = 30;

/** Borra del todo lo que lleva más de TRASH_DAYS días en la papelera. */
export async function purgeTrash() {
  const res = await db
    .delete(bookmarks)
    .where(sql`${bookmarks.deletedAt} < now() - make_interval(days => ${TRASH_DAYS})`)
    .returning({ id: bookmarks.id });
  if (res.length) console.log(`Papelera: ${res.length} ${res.length === 1 ? "marcador borrado" : "marcadores borrados"} definitivamente`);
}
