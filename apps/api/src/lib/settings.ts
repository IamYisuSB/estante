/** Ajustes de la instancia guardados en la base de datos (tabla settings). */
import { db } from '../db/index.js';
import { settings } from '../db/schema.js';
import { env } from '../env.js';

export type SmtpSettings = {
  host: string;
  port: number;
  /** true = TLS directo (puerto 465); false = STARTTLS si el servidor lo ofrece (587/25). */
  secure: boolean;
  user: string;
  pass: string;
  /** Remitente, p. ej. "Estante <estante@tudominio.com>". */
  from: string;
};

export type AppSettings = {
  instanceName: string;
  /** URL pública (https://estante.tudominio.com). Se usa en los enlaces de los correos. */
  publicUrl: string;
  registrationOpen: boolean;
  /** Las cuentas nuevas tienen que confirmar su correo antes de entrar (solo si hay correo configurado). */
  requireEmailVerification: boolean;
  smtp: SmtpSettings | null;
};

const defaults = (): AppSettings => ({
  instanceName: 'Estante',
  publicUrl: '',
  registrationOpen: env.ALLOW_REGISTRATION,
  requireEmailVerification: false,
  smtp: null,
});

let cache: AppSettings | null = null;

export async function getSettings(): Promise<AppSettings> {
  if (cache) return cache;
  const rows = await db.select().from(settings);
  const stored = Object.fromEntries(rows.map((r) => [r.key, r.value])) as Partial<AppSettings>;
  cache = { ...defaults(), ...stored };
  return cache;
}

export async function updateSettings(patch: Partial<AppSettings>) {
  const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
  for (const [key, value] of entries) {
    await db
      .insert(settings)
      .values({ key, value })
      .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
  }
  cache = null;
  return getSettings();
}

/** Ajustes para enseñar en la web: nunca la contraseña SMTP. */
export function publicSettings(s: AppSettings) {
  const { smtp, ...rest } = s;
  return {
    ...rest,
    smtp: smtp ? { ...smtp, pass: '', hasPassword: !!smtp.pass } : null,
  };
}

/** URL base para los enlaces de los correos: la configurada o, si no, la de la petición. */
export function baseUrl(s: AppSettings, requestUrl: string) {
  return (s.publicUrl || new URL(requestUrl).origin).replace(/\/+$/, '');
}
