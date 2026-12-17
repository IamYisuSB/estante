import { validate } from '../lib/validate.js';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { db } from '../db/index.js';
import { bookmarks, folders } from '../db/schema.js';
import { requireAuth, type AppEnv } from '../lib/auth.js';
import { assertFolder, folderSubtree } from '../lib/bookmarks.js';
import { assertRoom } from '../lib/limits.js';

const idParam = validate('param', z.object({ id: z.uuid() }));

export const folderRoutes = new Hono<AppEnv>()
  .use(requireAuth)

  /**
   * Lista plana de carpetas con el nº de marcadores directos (sin archivar).
   * La web monta el árbol con parentId y suma los totales de las subcarpetas.
   */
  .get('/', async (c) => {
    const userId = c.get('user').id;
    const rows = await db
      .select({
        id: folders.id,
        parentId: folders.parentId,
        name: folders.name,
        icon: folders.icon,
        position: folders.position,
        count: sql<number>`count(${bookmarks.id})::int`,
      })
      .from(folders)
      .leftJoin(
        bookmarks,
        and(eq(bookmarks.folderId, folders.id), isNull(bookmarks.archivedAt), isNull(bookmarks.deletedAt)),
      )
      .where(eq(folders.userId, userId))
      .groupBy(folders.id)
      .orderBy(folders.position, folders.name);

    const [totals] = await db
      .select({
        all: sql<number>`count(*) filter (where ${bookmarks.archivedAt} is null and ${bookmarks.deletedAt} is null)::int`,
        unfiled: sql<number>`count(*) filter (where ${bookmarks.archivedAt} is null and ${bookmarks.deletedAt} is null and ${bookmarks.folderId} is null)::int`,
        archived: sql<number>`count(*) filter (where ${bookmarks.archivedAt} is not null and ${bookmarks.deletedAt} is null)::int`,
        trash: sql<number>`count(*) filter (where ${bookmarks.deletedAt} is not null)::int`,
      })
      .from(bookmarks)
      .where(eq(bookmarks.userId, userId));

    return c.json({ folders: rows, totals: totals! });
  })

  .post(
    '/',
    validate(
      'json',
      z.object({
        name: z.string().trim().min(1).max(120),
        parentId: z.uuid().nullish(),
        icon: z.string().max(50).nullish(),
      }),
    ),
    async (c) => {
      const userId = c.get('user').id;
      const { name, parentId, icon } = c.req.valid('json');
      if (parentId) await assertFolder(userId, parentId);
      await assertRoom(userId, 'folders');

      const [{ next }] = await db
        .select({ next: sql<number>`coalesce(max(${folders.position}) + 1, 0)::int` })
        .from(folders)
        .where(
          and(eq(folders.userId, userId), parentId ? eq(folders.parentId, parentId) : isNull(folders.parentId)),
        );
      const [folder] = await db
        .insert(folders)
        .values({ userId, name, parentId: parentId ?? null, icon: icon ?? null, position: next })
        .returning();
      return c.json({ folder: folder! }, 201);
    },
  )

  .patch(
    '/:id',
    idParam,
    validate(
      'json',
      z.object({
        name: z.string().trim().min(1).max(120).optional(),
        parentId: z.uuid().nullable().optional(),
        icon: z.string().max(50).nullable().optional(),
        position: z.number().int().min(0).optional(),
      }),
    ),
    async (c) => {
      const userId = c.get('user').id;
      const { id } = c.req.valid('param');
      const body = c.req.valid('json');
      await assertFolder(userId, id);

      if (body.parentId) {
        await assertFolder(userId, body.parentId);
        // No se puede mover una carpeta dentro de sí misma o de una subcarpeta suya.
        const [cycle] = await db.execute<{ hit: boolean }>(
          sql`select exists (select 1 from ${folderSubtree(userId, id)} s where s.id = ${body.parentId}) as hit`,
        );
        if (cycle?.hit) throw new HTTPException(400, { message: 'No puedes mover una carpeta dentro de sí misma' });
      }

      const [folder] = await db.update(folders).set(body).where(eq(folders.id, id)).returning();
      return c.json({ folder: folder! });
    },
  )

  /** Borra la carpeta y sus subcarpetas. Sus marcadores pasan a "Sin carpeta". */
  .delete('/:id', idParam, async (c) => {
    const userId = c.get('user').id;
    const { id } = c.req.valid('param');
    await assertFolder(userId, id);
    await db.delete(folders).where(eq(folders.id, id));
    return c.body(null, 204);
  });
