/** Copia de la biblioteca de una cuenta para llevársela: JSON completo o HTML importable en cualquier navegador. */
import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { bookmarks, bookmarkTags, folders, highlights, tags, users } from '../db/schema.js';
import { bookmarkColumns } from './bookmarks.js';

export async function loadLibrary(userId: string) {
  const [account] = await db
    .select({ name: users.name, email: users.email, createdAt: users.createdAt })
    .from(users)
    .where(eq(users.id, userId));
  const folderRows = await db
    .select({ id: folders.id, parentId: folders.parentId, name: folders.name, icon: folders.icon, position: folders.position })
    .from(folders)
    .where(eq(folders.userId, userId))
    .orderBy(folders.position, folders.name);
  const rows = await db
    .select(bookmarkColumns)
    .from(bookmarks)
    .where(eq(bookmarks.userId, userId))
    .orderBy(bookmarks.createdAt);
  const tagRows = await db
    .select({ bookmarkId: bookmarkTags.bookmarkId, name: tags.name })
    .from(bookmarkTags)
    .innerJoin(tags, eq(tags.id, bookmarkTags.tagId))
    .where(eq(tags.userId, userId))
    .orderBy(tags.name);
  const hlRows = await db
    .select({ bookmarkId: highlights.bookmarkId, text: highlights.text, createdAt: highlights.createdAt })
    .from(highlights)
    .where(eq(highlights.userId, userId))
    .orderBy(highlights.createdAt);

  const tagsOf = Map.groupBy(tagRows, (t) => t.bookmarkId);
  const hlOf = Map.groupBy(hlRows, (h) => h.bookmarkId);
  return {
    exportedAt: new Date(),
    account: account!,
    folders: folderRows,
    bookmarks: rows.map((b) => ({
      ...b,
      tags: (tagsOf.get(b.id) ?? []).map((t) => t.name),
      highlights: (hlOf.get(b.id) ?? []).map(({ text, createdAt }) => ({ text, createdAt })),
    })),
  };
}

type Library = Awaited<ReturnType<typeof loadLibrary>>;

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const unix = (d: Date) => Math.floor(d.getTime() / 1000);

/** Formato «Netscape bookmarks», el que importan Chrome, Firefox, Edge y Safari. Sin la papelera. */
export function toBookmarksHtml(lib: Library) {
  const live = lib.bookmarks.filter((b) => !b.deletedAt);
  const inFolder = Map.groupBy(live, (b) => b.folderId);
  const childrenOf = Map.groupBy(lib.folders, (f) => f.parentId);

  const level = (folderId: string | null, pad: string): string[] => [
    `${pad}<DL><p>`,
    ...(childrenOf.get(folderId) ?? []).flatMap((f) => [`${pad}  <DT><H3>${esc(f.name)}</H3>`, ...level(f.id, `${pad}  `)]),
    ...(inFolder.get(folderId) ?? []).flatMap((b) => {
      const tagAttr = b.tags.length ? ` TAGS="${esc(b.tags.join(','))}"` : '';
      const line = `${pad}  <DT><A HREF="${esc(b.url)}" ADD_DATE="${unix(b.createdAt)}"${tagAttr}>${esc(b.title)}</A>`;
      return b.note ? [line, `${pad}  <DD>${esc(b.note)}`] : [line];
    }),
    `${pad}</DL><p>`,
  ];

  return [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Marcadores de Estante</TITLE>',
    '<H1>Marcadores de Estante</H1>',
    ...level(null, ''),
    '',
  ].join('\n');
}
