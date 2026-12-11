import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { env } from '../env.js';
import * as schema from './schema.js';

export const client = postgres(env.DATABASE_URL, { max: 10, onnotice: () => {} });
export const db = drizzle({ client, schema, casing: 'snake_case' });
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Carpeta con las migraciones SQL generadas por drizzle-kit (apps/api/drizzle). */
const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url));

export async function runMigrations() {
  await migrate(db, { migrationsFolder });
}
