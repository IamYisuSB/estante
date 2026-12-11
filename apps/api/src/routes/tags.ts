import { validate } from '../lib/validate.js';
import { and, eq, sql, type SQL } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { db } from '../db/index.js';
import { bookmarks, bookmarkTags, highlights, tags } from '../db/schema.js';
import { requireAuth, type AppEnv } from '../lib/auth.js';
import { folderSubtree, normalizeTag } from '../lib/bookmarks.js';

const idParam = validate('param', z.object({ id: z.uuid() }));

export const tagRoutes = new Hono<AppEnv>()
  .use(requireAuth)

  /**
   * Etiquetas con su nº de marcadores (sin archivar).
   * Con folderId cuenta solo dentro de esa carpeta y subcarpetas (las "pestañas" de la vista de carpeta).
   */
  .get(
    '/',
    validate('query', z.object({ folderId: z.union([z.uuid(), z.literal('none')]).optional() })),
    async (c) => {
      const userId = c.get('user').id;
      const { folderId } = c.req.valid('query');

      const scope: SQL[] = [sql`${bookmarks.archivedAt} is null`, sql`${bookmarks.deletedAt} is null`];
      if (folderId === 'none') scope.push(sql`${bookmarks.folderId} is null`);
      else if (folderId) scope.push(sql`${bookmarks.folderId} in ${folderSubtree(userId, folderId)}`);

      const rows = await db
        .select({ id: tags.id, name: tags.name, count: sql<number>`count(${bookmarks.id})::int` })
        .from(tags)
        .leftJoin(bookmarkTags, eq(bookmarkTags.tagId, tags.id))
        .leftJoin(bookmarks, and(eq(bookmarks.id, bookmarkTags.bookmarkId), ...scope))
        .where(eq(tags.userId, userId))
        .groupBy(tags.id)
        .having(folderId ? sql`count(${bookmarks.id}) > 0` : undefined)
        .orderBy(sql`count(${bookmarks.id}) desc`, tags.name);
      return c.json({ tags: rows });
    },
  )

  /** Renombrar. Si ya existe una etiqueta con ese nombre, se fusionan. */
  .patch('/:id', idParam, validate('json', z.object({ name: z.string().min(1).max(60) })), async (c) => {
    const userId = c.get('user').id;
    const { id } = c.req.valid('param');
    const name = normalizeTag(c.req.valid('json').name);
    if (!name) throw new HTTPException(400, { message: 'Nombre vacío' });

    const [tag] = await db.select().from(tags).where(and(eq(tags.id, id), eq(tags.userId, userId)));
    if (!tag) throw new HTTPException(404, { message: 'Etiqueta no encontrada' });

    const [target] = await db.select().from(tags).where(and(eq(tags.userId, userId), eq(tags.name, name)));
    if (target && target.id !== id) {
      await db.transaction(async (tx) => {
        await tx.execute(sql`
          insert into ${bookmarkTags} (bookmark_id, tag_id)
          select bookmark_id, ${target.id} from ${bookmarkTags} where tag_id = ${id}
          on conflict do nothing`);
        await tx.delete(tags).where(eq(tags.id, id));
      });
      return c.json({ tag: target, merged: true });
    }

    const [updated] = await db.update(tags).set({ name }).where(eq(tags.id, id)).returning();
    return c.json({ tag: updated!, merged: false });
  })

  .delete('/:id', idParam, async (c) => {
    const userId = c.get('user').id;
    const res = await db
      .delete(tags)
      .where(and(eq(tags.id, c.req.valid('param').id), eq(tags.userId, userId)))
      .returning({ id: tags.id });
    if (res.length === 0) throw new HTTPException(404, { message: 'Etiqueta no encontrada' });
    return c.body(null, 204);
  });

export const highlightRoutes = new Hono<AppEnv>()
  .use(requireAuth)
  .delete('/:id', idParam, async (c) => {
    const userId = c.get('user').id;
    const res = await db
      .delete(highlights)
      .where(and(eq(highlights.id, c.req.valid('param').id), eq(highlights.userId, userId)))
      .returning({ id: highlights.id });
    if (res.length === 0) throw new HTTPException(404, { message: 'Resaltado no encontrado' });
    return c.body(null, 204);
  });
