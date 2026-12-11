import { z } from 'zod';

// Mensajes de validación en español para toda la API.
z.config(z.locales.es());

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().default(3000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  ALLOW_REGISTRATION: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  WEB_ORIGIN: z.string().optional(),
  /** Carpeta con la web compilada. Si existe, la API también la sirve. */
  WEB_DIR: z.string().default('../web/dist'),
});

export const env = schema.parse(process.env);
export const isProd = env.NODE_ENV === 'production';
