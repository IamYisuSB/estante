import { serve } from '@hono/node-server';
import { app } from './app.js';
import { client, runMigrations } from './db/index.js';
import { env } from './env.js';

await runMigrations();

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`Estante API escuchando en http://localhost:${info.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close();
    client.end().finally(() => process.exit(0));
  });
}
