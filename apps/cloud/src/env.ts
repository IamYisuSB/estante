/**
 * Valores de la versión alojada. Se importa ANTES que la API, que lee `process.env` al cargarse.
 * Lo que ya esté definido en Netlify manda.
 */
const defaults: Record<string, string | undefined> = {
  DB_SERVERLESS: 'true',
  // Netlify da la dirección del sitio en URL (con el dominio propio, si lo hay).
  PUBLIC_URL: process.env.URL,
  // Con todas las cuentas llenas son 150.000 marcadores, unos 400 MB: caben en los 500 de Supabase gratis.
  MAX_USERS: '150',
  MAX_BOOKMARKS_PER_USER: '1000',
};

for (const [key, value] of Object.entries(defaults)) {
  if (value !== undefined && !process.env[key]) process.env[key] = value;
}
// Siempre en producción: la cookie de sesión tiene que ir marcada como segura.
Object.assign(process.env, { NODE_ENV: 'production' });
