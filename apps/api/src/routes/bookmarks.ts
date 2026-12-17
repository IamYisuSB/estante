import { validate } from '../lib/validate.js';
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { db } from '../db/index.js';
import { bookmarks, bookmarkTags, highlights, tags } from '../db/schema.js';
import { requireAuth, type AppEnv } from '../lib/auth.js';
import {
  assertFolder,
  bookmarkColumns,
  folderSubtree,
  getBookmarkDetail,
  normalizeTag,
  refreshMetadata,
  refreshMetadataInBackground,
  registerVisit,
  savedKey,
  setBookmarkTags,
  withTagsAndCounts,
} from '../lib/bookmarks.js';
import { loadLibrary, toBookmarksHtml } from '../lib/export.js';
import { assertFetchAllowed, assertRoom } from '../lib/limits.js';
import { domainOf, normalizeUrl } from '../lib/metadata.js';

const idParam = validate('param', z.object({ id: z.uuid() }));

const urlSchema = z
  .string()
  .min(1)
  .max(4000)
  .transform((v, ctx) => {
    try {
      return normalizeUrl(v);
    } catch (err) {
      ctx.addIssue({ code: 'custom', message: err instanceof Error ? err.message : 'URL no válida' });
      return z.NEVER;
    }
  });

const tagList = z.array(z.string().max(60)).max(30);

const listQuery = z.object({
  /** uuid de carpeta, "none" = sin carpeta, vacío = todas */
  folderId: z.union([z.uuid(), z.literal('none')]).optional(),
  /** incluir subcarpetas (por defecto sí) */
  recursive: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  /** una o varias etiquetas separadas por coma; deben estar todas */
  tags: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(',').map(normalizeTag).filter(Boolean) : [])),
  q: z.string().trim().max(200).optional(),
  archived: z.enum(['false', 'true', 'all']).default('false'),
  /** true = ver la papelera (ignora `archived`) */
  trash: z.enum(['true']).optional(),
  hasNote: z.enum(['true']).optional(),
  hasHighlights: z.enum(['true']).optional(),
  /** solo los guardados en los últimos N días */
  days: z.coerce.number().int().positive().max(3650).optional(),
  sort: z.enum(['recent', 'oldest', 'title', 'relevance', 'visited']).default('recent'),
  limit: z.coerce.number().int().min(1).max(200).default(60),
  offset: z.coerce.number().int().min(0).default(0),
});

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (m) => `\\${m}`);

export const bookmarkRoutes = new Hono<AppEnv>()
  .use(requireAuth)

  .get('/', validate('query', listQuery), async (c) => {
    const userId = c.get('user').id;
    const q = c.req.valid('query');
    const where: SQL[] = [eq(bookmarks.userId, userId)];

    if (q.folderId === 'none') where.push(isNull(bookmarks.folderId));
    else if (q.folderId && q.recursive) where.push(sql`${bookmarks.folderId} in ${folderSubtree(userId, q.folderId)}`);
    else if (q.folderId) where.push(eq(bookmarks.folderId, q.folderId));

    if (q.trash) where.push(isNotNull(bookmarks.deletedAt));
    else {
      where.push(isNull(bookmarks.deletedAt));
      if (q.archived === 'false') where.push(isNull(bookmarks.archivedAt));
      if (q.archived === 'true') where.push(isNotNull(bookmarks.archivedAt));
    }
    if (q.hasNote) where.push(sql`coalesce(${bookmarks.note}, '') <> ''`);
    if (q.hasHighlights) {
      where.push(sql`exists (select 1 from ${highlights} h where h.bookmark_id = ${bookmarks.id})`);
    }
    if (q.days) where.push(sql`${bookmarks.createdAt} > now() - make_interval(days => ${q.days})`);

    for (const tag of q.tags) {
      where.push(sql`exists (
        select 1 from ${bookmarkTags} bt join ${tags} t on t.id = bt.tag_id
        where bt.bookmark_id = ${bookmarks.id} and t.name = ${tag}
      )`);
    }

    let rank: SQL | undefined;
    if (q.q) {
      const like = `%${escapeLike(q.q)}%`;
      const tsq = sql`websearch_to_tsquery('spanish', ${q.q})`;
      rank = sql`ts_rank(${bookmarks.searchVector}, ${tsq})`;
      where.push(sql`(
        ${bookmarks.searchVector} @@ ${tsq}
        or ${bookmarks.title} ilike ${like}
        or ${bookmarks.url} ilike ${like}
        or ${bookmarks.note} ilike ${like}
        or exists (select 1 from ${highlights} h where h.bookmark_id = ${bookmarks.id} and h.text ilike ${like})
        or exists (
          select 1 from ${bookmarkTags} bt join ${tags} t on t.id = bt.tag_id
          where bt.bookmark_id = ${bookmarks.id} and t.name ilike ${like}
        )
      )`);
    }

    const orderBy =
      q.sort === 'oldest'
        ? [asc(bookmarks.createdAt)]
        : q.sort === 'title'
          ? [asc(sql`lower(${bookmarks.title})`)]
          : q.sort === 'visited'
            ? [sql`${bookmarks.lastVisitedAt} desc nulls last`, desc(bookmarks.createdAt)]
          : q.sort === 'relevance' && rank
            ? [desc(rank), desc(bookmarks.createdAt)]
            : q.trash
              ? [desc(bookmarks.deletedAt)]
              : [desc(bookmarks.createdAt)];

    const rows = await db
      .select({ ...bookmarkColumns, total: sql<number>`count(*) over()::int` })
      .from(bookmarks)
      .where(and(...where))
      .orderBy(...orderBy)
      .limit(q.limit)
      .offset(q.offset);

    const total = rows[0]?.total ?? 0;
    const items = await withTagsAndCounts(rows.map(({ total: _, ...r }) => r));
    const nextOffset = q.offset + rows.length < total ? q.offset + rows.length : null;
    return c.json({ items, total, nextOffset });
  })

  /** Descarga de toda la biblioteca: `json` (completa) o `html` (para importarla en un navegador). */
  .get('/export', validate('query', z.object({ format: z.enum(['json', 'html']).default('json') })), async (c) => {
    const { format } = c.req.valid('query');
    const library = await loadLibrary(c.get('user').id);
    const day = library.exportedAt.toISOString().slice(0, 10);
    c.header('Content-Disposition', `attachment; filename="estante-${day}.${format}"`);
    c.header('Cache-Control', 'no-store');
    if (format === 'html') {
      c.header('Content-Type', 'text/html; charset=utf-8');
      return c.body(toBookmarksHtml(library));
    }
    c.header('Content-Type', 'application/json; charset=utf-8');
    return c.body(JSON.stringify(library, null, 2));
  })

  /**
   * Para la extensión: huellas de todo lo guardado. Con ellas sabe sin preguntar si la página abierta
   * está en el estante, y así no manda aquí las direcciones de lo que visitas.
   */
  .get('/saved-keys', async (c) => {
    const rows = await db
      .select({ url: bookmarks.url })
      .from(bookmarks)
      .where(and(eq(bookmarks.userId, c.get('user').id), isNull(bookmarks.deletedAt)));
    return c.json({ keys: rows.map((r) => savedKey(r.url)) });
  })

  /** Para la extensión: ¿esta página ya está guardada? */
  .get('/lookup', validate('query', z.object({ url: urlSchema })), async (c) => {
    const userId = c.get('user').id;
    const { url } = c.req.valid('query');
    const [row] = await db
      .select({ id: bookmarks.id })
      .from(bookmarks)
      .where(and(eq(bookmarks.userId, userId), eq(bookmarks.url, url.toString()), isNull(bookmarks.deletedAt)))
      .limit(1);
    return c.json({ bookmark: row ? await getBookmarkDetail(userId, row.id) : null });
  })

  /**
   * La extensión avisa de que se ha abierto una página guardada: anota la visita.
   * Responde si la página está guardada.
   */
  .post('/visit', validate('json', z.object({ url: urlSchema })), async (c) => {
    const visit = await registerVisit(c.get('user').id, { url: c.req.valid('json').url.toString() });
    return c.json({ saved: !!visit, visit });
  })

  .post(
    '/',
    validate(
      'json',
      z.object({
        url: urlSchema,
        title: z.string().trim().max(500).optional(),
        description: z.string().max(2000).optional(),
        faviconUrl: z.url().max(2000).optional(),
        folderId: z.uuid().nullish(),
        note: z.string().max(20000).optional(),
        tags: tagList.optional(),
        highlights: z.array(z.string().trim().min(1).max(5000)).max(50).optional(),
        /** false = no descargar metadatos de la página */
        fetchMetadata: z.boolean().default(true),
      }),
    ),
    async (c) => {
      const userId = c.get('user').id;
      const body = c.req.valid('json');
      const url = body.url.toString();
      if (body.folderId) await assertFolder(userId, body.folderId);

      const [dup] = await db
        .select({ id: bookmarks.id, deletedAt: bookmarks.deletedAt })
        .from(bookmarks)
        .where(and(eq(bookmarks.userId, userId), eq(bookmarks.url, url)))
        .limit(1);
      if (!dup) await assertRoom(userId, 'bookmarks');
      if (body.highlights) await assertRoom(userId, 'highlights', body.highlights.length);
      if (body.fetchMetadata) await assertFetchAllowed(userId);
      // Si estaba en la papelera, se descarta la copia vieja y se guarda de nuevo.
      if (dup?.deletedAt) await db.delete(bookmarks).where(eq(bookmarks.id, dup.id));
      else if (dup) {
        return c.json({ error: 'Esta página ya está guardada', bookmarkId: dup.id }, 409);
      }

      const id = await db.transaction(async (tx) => {
        const [row] = await tx
          .insert(bookmarks)
          .values({
            userId,
            url,
            domain: domainOf(body.url),
            title: body.title || domainOf(body.url),
            description: body.description ?? null,
            faviconUrl: body.faviconUrl ?? null,
            folderId: body.folderId ?? null,
            note: body.note ?? null,
          })
          .returning({ id: bookmarks.id });
        if (body.tags) await setBookmarkTags(tx, userId, row!.id, body.tags);
        if (body.highlights?.length) {
          await tx
            .insert(highlights)
            .values(body.highlights.map((text) => ({ userId, bookmarkId: row!.id, text })));
        }
        return row!.id;
      });

      if (body.fetchMetadata) refreshMetadataInBackground(id, url, !body.title);
      return c.json({ bookmark: await getBookmarkDetail(userId, id) }, 201);
    },
  )

  .get('/:id', idParam, async (c) => {
    return c.json({ bookmark: await getBookmarkDetail(c.get('user').id, c.req.valid('param').id) });
  })

  .patch(
    '/:id',
    idParam,
    validate(
      'json',
      z.object({
        url: urlSchema.optional(),
        title: z.string().trim().min(1).max(500).optional(),
        folderId: z.uuid().nullable().optional(),
        note: z.string().max(20000).nullable().optional(),
        tags: tagList.optional(),
        archived: z.boolean().optional(),
      }),
    ),
    async (c) => {
      const userId = c.get('user').id;
      const { id } = c.req.valid('param');
      const { url, tags: tagNames, archived, ...rest } = c.req.valid('json');
      await getBookmarkDetail(userId, id); // 404 si no es suyo
      if (rest.folderId) await assertFolder(userId, rest.folderId);

      await db.transaction(async (tx) => {
        await tx
          .update(bookmarks)
          .set({
            // updatedAt siempre, para que el UPDATE nunca quede vacío (p. ej. si solo cambian las etiquetas)
            updatedAt: new Date(),
            ...rest,
            ...(url ? { url: url.toString(), domain: domainOf(url) } : {}),
            ...(archived === undefined ? {} : { archivedAt: archived ? new Date() : null }),
          })
          .where(eq(bookmarks.id, id));
        if (tagNames) await setBookmarkTags(tx, userId, id, tagNames);
      }).catch((err) => {
        if (String(err?.cause?.code ?? err?.code) === '23505') {
          throw new HTTPException(409, { message: 'Ya tienes otro marcador con esa URL' });
        }
        throw err;
      });

      return c.json({ bookmark: await getBookmarkDetail(userId, id) });
    },
  )

  /**
   * Acciones sobre varios marcadores. `trash` los manda a la papelera, `restore` los saca
   * y `delete` los borra definitivamente.
   */
  .post(
    '/bulk',
    validate(
      'json',
      z.object({
        ids: z.array(z.uuid()).min(1).max(500),
        action: z.enum(['move', 'archive', 'unarchive', 'trash', 'restore', 'delete']),
        folderId: z.uuid().nullable().optional(),
      }),
    ),
    async (c) => {
      const userId = c.get('user').id;
      const { ids, action, folderId } = c.req.valid('json');
      const mine = and(eq(bookmarks.userId, userId), inArray(bookmarks.id, ids));
      if (action === 'move') {
        if (folderId) await assertFolder(userId, folderId);
        await db.update(bookmarks).set({ folderId: folderId ?? null }).where(mine);
      } else if (action === 'archive') {
        await db.update(bookmarks).set({ archivedAt: new Date() }).where(mine);
      } else if (action === 'unarchive') {
        await db.update(bookmarks).set({ archivedAt: null }).where(mine);
      } else if (action === 'trash') {
        await db.update(bookmarks).set({ deletedAt: new Date() }).where(and(mine, isNull(bookmarks.deletedAt)));
      } else if (action === 'restore') {
        await db.update(bookmarks).set({ deletedAt: null }).where(mine);
      } else {
        await db.delete(bookmarks).where(mine);
      }
      return c.body(null, 204);
    },
  )

  /** Vacía la papelera. */
  .delete('/trash', async (c) => {
    const res = await db
      .delete(bookmarks)
      .where(and(eq(bookmarks.userId, c.get('user').id), isNotNull(bookmarks.deletedAt)))
      .returning({ id: bookmarks.id });
    return c.json({ deleted: res.length });
  })

  /** Manda el marcador a la papelera; si ya estaba en ella (o con ?permanent=true), lo borra del todo. */
  .delete('/:id', idParam, validate('query', z.object({ permanent: z.enum(['true']).optional() })), async (c) => {
    const userId = c.get('user').id;
    const { id } = c.req.valid('param');
    const mine = and(eq(bookmarks.id, id), eq(bookmarks.userId, userId));
    const [row] = await db.select({ deletedAt: bookmarks.deletedAt }).from(bookmarks).where(mine);
    if (!row) throw new HTTPException(404, { message: 'Marcador no encontrado' });
    if (row.deletedAt || c.req.valid('query').permanent) await db.delete(bookmarks).where(mine);
    else await db.update(bookmarks).set({ deletedAt: new Date() }).where(mine);
    return c.body(null, 204);
  })

  /** Vuelve a descargar título, descripción e imagen de la página. */
  .post('/:id/refresh', idParam, async (c) => {
    const userId = c.get('user').id;
    const { id } = c.req.valid('param');
    const current = await getBookmarkDetail(userId, id);
    await assertFetchAllowed(userId);
    try {
      await refreshMetadata(id, current.url, true);
    } catch (err) {
      throw new HTTPException(502, { message: `No se pudo leer la página: ${err instanceof Error ? err.message : err}` });
    }
    return c.json({ bookmark: await getBookmarkDetail(userId, id) });
  })

  /** La web avisa de que has abierto el marcador. */
  .post('/:id/visit', idParam, async (c) => {
    const visit = await registerVisit(c.get('user').id, { id: c.req.valid('param').id });
    if (!visit) throw new HTTPException(404, { message: 'Marcador no encontrado' });
    return c.json({ visit });
  })

  .post(
    '/:id/highlights',
    idParam,
    validate('json', z.object({ text: z.string().trim().min(1).max(5000) })),
    async (c) => {
      const userId = c.get('user').id;
      const { id } = c.req.valid('param');
      await getBookmarkDetail(userId, id);
      await assertRoom(userId, 'highlights');
      const [hl] = await db
        .insert(highlights)
        .values({ userId, bookmarkId: id, text: c.req.valid('json').text })
        .returning({ id: highlights.id, text: highlights.text, createdAt: highlights.createdAt });
      return c.json({ highlight: hl! }, 201);
    },
  );
