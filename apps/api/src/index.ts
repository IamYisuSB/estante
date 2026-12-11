import { serve } from '@hono/node-server';
import { app } from './app.js';
import { client, runMigrations } from './db/index.js';
import { env } from './env.js';
import { purgeTrash } from './lib/bookmarks.js';

await runMigrations();

// Vaciar lo que lleva más de 30 días en la papelera: al arrancar y cada 6 horas.
const purge = () => purgeTrash().catch((err) => console.error('Error al purgar la papelera', err));
void purge();
const purgeTimer = setInterval(purge, 6 * 60 * 60 * 1000);
purgeTimer.unref();

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`Estante API escuchando en http://localhost:${info.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close();
    client.end().finally(() => process.exit(0));
  });
}
