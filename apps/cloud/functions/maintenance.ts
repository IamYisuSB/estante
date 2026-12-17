/** Limpieza diaria: papelera de más de 30 días, sesiones y enlaces caducados y cuentas sin confirmar. */
import '../src/env.js';
import type { Config } from '@netlify/functions';
import { runMaintenance } from '../../api/src/lib/maintenance.js';

export default async () => {
  await runMaintenance({ purgeUnverified: true });
  console.log('Limpieza diaria hecha');
};

export const config: Config = { schedule: '17 4 * * *' };
