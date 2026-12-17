import { z } from 'zod';

// Mensajes de validación en español para toda la API.
z.config(z.locales.es());

const flag = z
  .string()
  .optional()
  .transform((v) => v === 'true');

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().default(3000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  ALLOW_REGISTRATION: flag,
  WEB_ORIGIN: z.string().optional(),
  /** Carpeta con la web compilada. Si existe, la API también la sirve. */
  WEB_DIR: z.string().default('../web/dist'),

  // ── Para alojarlo en funciones serverless o abrirlo al público; en Docker no hace falta ninguna ──
  /** Conexión apta para funciones y para un pooler en modo transacción. */
  DB_SERVERLESS: flag,
  /** Si está, solo este correo puede crear la primera cuenta (la de administrador). */
  ADMIN_EMAIL: z.string().trim().toLowerCase().optional(),
  /** Valores iniciales de Ajustes → General. 0 = sin límite. */
  PUBLIC_URL: z.string().default(''),
  MAX_USERS: z.coerce.number().int().min(0).default(0),
  MAX_BOOKMARKS_PER_USER: z.coerce.number().int().min(0).default(0),
});

export const env = schema.parse(process.env);
export const isProd = env.NODE_ENV === 'production';
