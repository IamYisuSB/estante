/** Toda la API de Estante (apps/api) en una función de Netlify. */
import '../src/env.js';
import type { Config, Context } from '@netlify/functions';
import { app } from '../../api/src/app.js';
import { withWaitUntil } from '../../api/src/lib/background.js';

export default (req: Request, context: Context) => {
  // La IP la dice Netlify: la cabecera que mande el cliente se puede falsificar.
  const headers = new Headers(req.headers);
  headers.set('x-forwarded-for', context.ip || 'local');
  return withWaitUntil(
    (promise) => context.waitUntil(promise),
    () => app.fetch(new Request(req, { headers })),
  );
};

export const config: Config = {
  path: '/api/*',
  // Freno general por conexión. Los límites finos (entrada, registro…) están en la API.
  rateLimit: { windowLimit: 300, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
