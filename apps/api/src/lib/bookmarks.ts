import { and, eq, inArray, sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { db, type Tx } from '../db/index.js';
import { bookmarks, bookmarkTags, folders, highlights, tags } from '../db/schema.js';
import { fetchMetadata } from './metadata.js';

type DbLike = typeof db | Tx;

export const normalizeTag = (name: string) => name.trim().replace(/^#/, '').toLowerCase().replace(/\s+/g, '-');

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
  const clean = [...new Set(names.map(normalizeTag).filter(Boolean))];
  await tx.delete(bookmarkTags).where(eq(bookmarkTags.bookmarkId, bookmarkId));
  if (clean.length === 0) return;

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
  refreshMetadata(id, url, overwriteTitle).catch((err) => {
    console.warn(`[metadata] ${url}: ${err instanceof Error ? err.message : err}`);
  });
}

/** SQL con los ids de una carpeta y todas sus subcarpetas. */
export const folderSubtree = (userId: string, folderId: string) => sql`(
  with recursive sub as (
    select id from ${folders} where id = ${folderId} and user_id = ${userId}
    union all
    select f.id from ${folders} f join sub on f.parent_id = sub.id
  ) select id from sub
)`;
