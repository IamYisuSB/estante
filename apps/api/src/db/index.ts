import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { env } from '../env.js';
import * as schema from './schema.js';

/**
 * En serverless cada instancia atiende una petición y la base de datos va detrás de un pooler en modo
 * transacción: una sola conexión, sin sentencias preparadas y sin encadenar consultas. Como va por
 * internet, siempre cifrada (salvo en pruebas contra este mismo equipo).
 */
const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(env.DATABASE_URL);
const serverless = {
  max: 1,
  prepare: false,
  max_pipeline: 1,
  idle_timeout: 20,
  connect_timeout: 10,
  ssl: isLocal ? false : ('require' as const),
};

export const client = postgres(env.DATABASE_URL, {
  ...(env.DB_SERVERLESS ? serverless : { max: 10 }),
  onnotice: () => {},
});
export const db = drizzle({ client, schema, casing: 'snake_case' });
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export async function runMigrations() {
  // Carpeta con las migraciones SQL generadas por drizzle-kit (apps/api/drizzle).
  const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url));
  await migrate(db, { migrationsFolder });
}
