import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { logger } from 'hono/logger';
import { secureHeaders } from 'hono/secure-headers';
import { env } from './env.js';
import { adminRoutes } from './routes/admin.js';
import { authRoutes } from './routes/auth.js';
import { bookmarkRoutes } from './routes/bookmarks.js';
import { folderRoutes } from './routes/folders.js';
import { highlightRoutes, tagRoutes } from './routes/tags.js';

const isExtension = (origin: string) => /^(chrome|moz|safari-web)-extension:\/\//.test(origin);

const api = new Hono()
  .get('/health', (c) => c.json({ ok: true }))
  .route('/auth', authRoutes)
  .route('/admin', adminRoutes)
  .route('/folders', folderRoutes)
  .route('/bookmarks', bookmarkRoutes)
  .route('/tags', tagRoutes)
  .route('/highlights', highlightRoutes);

/** Al log va la ruta sin parámetros (llevan búsquedas y páginas) ni el código de los enlaces de contraseña. */
const logLine = (line: string) => console.log(line.replace(/\?\S*/, '').replace(/(\/auth\/reset\/)\S+/, '$1…'));

export const app = new Hono()
  .use(logger(logLine))
  .use(secureHeaders())
  .use(
    '/api/*',
    cors({
      origin: (origin) => (isExtension(origin) || origin === env.WEB_ORIGIN ? origin : null),
      credentials: true,
      allowHeaders: ['Content-Type', 'Authorization'],
      allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      // El navegador recuerda el permiso y no lo pregunta antes de cada llamada de la extensión.
      maxAge: 7200,
    }),
  )
  .route('/api', api);

// En producción el mismo servidor sirve la web compilada (apps/web/dist).
if (existsSync(join(env.WEB_DIR, 'index.html'))) {
  app.use(
    '/assets/*',
    async (c, next) => {
      await next();
      c.header('Cache-Control', 'public, max-age=31536000, immutable');
    },
    serveStatic({ root: env.WEB_DIR }),
  );
  app.use('/*', serveStatic({ root: env.WEB_DIR }));
  // Cualquier otra ruta que no sea /api devuelve la app (SPA).
  app.get('*', async (c, next) => (c.req.path.startsWith('/api/') ? next() : serveStatic({ path: join(env.WEB_DIR, 'index.html') })(c, next)));
}

app
  .notFound((c) => c.json({ error: 'No encontrado' }, 404))
  .onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
    console.error(err);
    return c.json({ error: 'Error interno' }, 500);
  });

/** Tipo de la API para el cliente tipado (`hc<ApiType>`) de la web y la extensión. */
export type ApiType = typeof api;
