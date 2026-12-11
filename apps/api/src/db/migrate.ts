import { client, runMigrations } from './index.js';

await runMigrations();
console.log('Migraciones aplicadas');
await client.end();
