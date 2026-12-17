/** Prepara la base de datos: aplica las migraciones y cierra el acceso que no sea el de la API. */
import '../src/env.js';
import { sql } from 'drizzle-orm';
import { client, db, runMigrations } from '../../api/src/db/index.js';

await runMigrations();

// Neon (y Supabase) pueden exponer las tablas de `public` con su Data API. Con RLS activado y sin ninguna regla,
// por ahí no se lee ni se escribe nada; Estante entra como dueño de las tablas y no le afecta.
await db.execute(sql`
  do $$
  declare t record;
  begin
    for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
    loop
      execute format('alter table public.%I enable row level security', t.relname);
    end loop;
  end $$`);

await client.end();
console.log('Base de datos al día');
