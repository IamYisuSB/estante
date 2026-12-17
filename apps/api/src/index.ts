import { serve } from '@hono/node-server';
import { app } from './app.js';
import { client, runMigrations } from './db/index.js';
import { env } from './env.js';
import { runMaintenance } from './lib/maintenance.js';

await runMigrations();

// Papelera de más de 30 días, sesiones y enlaces caducados: al arrancar y cada 6 horas.
const clean = () => runMaintenance().catch((err) => console.error('Error en la limpieza periódica', err));
void clean();
setInterval(clean, 6 * 60 * 60 * 1000).unref();

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`Estante API escuchando en http://localhost:${info.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close();
    client.end().finally(() => process.exit(0));
  });
}
