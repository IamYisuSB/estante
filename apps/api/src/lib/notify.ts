/**
 * Avisos por correo: a cada persona sobre su cuenta y a los administradores sobre la instancia.
 * Cada uno se activa o desactiva en Ajustes → Notificaciones. Sin correo configurado no se manda nada.
 * Nunca hacen fallar la petición que los provoca: los errores solo se anotan en el log.
 */
import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { users } from '../db/schema.js';
import { createPasswordToken } from './auth.js';
import { background } from './background.js';
import { mailEnabled, sendMail, simpleMail } from './mail.js';
import { baseUrl, getSettings } from './settings.js';

export const NOTIFICATIONS = {
  /** Entran en mi cuenta desde un navegador o dispositivo que no tenía sesión abierta. */
  newLogin: { default: true, admin: false },
  /** Cambian mi contraseña, mi correo o el doble factor. */
  security: { default: true, admin: false },
  /** Cualquier otra persona inicia sesión. */
  adminLogin: { default: false, admin: true },
  /** Se crea una cuenta (registro, alta o invitación). */
  adminNewMember: { default: true, admin: true },
  /** Una dirección IP queda bloqueada por demasiados intentos fallidos. */
  adminLoginBlocked: { default: true, admin: true },
} as const;

export type NotificationKey = keyof typeof NOTIFICATIONS;
export type NotificationPrefs = Record<NotificationKey, boolean>;
export const NOTIFICATION_KEYS = Object.keys(NOTIFICATIONS) as [NotificationKey, ...NotificationKey[]];

type PrefsUser = { role: string; notifications: Record<string, boolean> | null };

/** Preferencias completas (con los valores por defecto); los avisos de admin solo para admins. */
export function notificationPrefs(user: PrefsUser): Partial<NotificationPrefs> {
  const out: Partial<NotificationPrefs> = {};
  for (const key of NOTIFICATION_KEYS) {
    const def = NOTIFICATIONS[key];
    if (def.admin && user.role !== 'admin') continue;
    out[key] = user.notifications?.[key] ?? def.default;
  }
  return out;
}

const wants = (user: PrefsUser, key: NotificationKey) => !!notificationPrefs(user)[key];

// ── Ayudas ────────────────────────────────────────────────────────────────

const dateFmt = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZoneName: 'short',
});
const now = () => dateFmt.format(new Date());

/** "Edge en Windows", "Firefox en Android"… a partir del user-agent. */
export function deviceLabel(ua: string | null | undefined) {
  if (!ua) return 'Desconocido';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/.test(ua)
      ? 'Opera'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : /curl|node|undici/i.test(ua)
              ? 'Programa'
              : 'Navegador';
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /Android/.test(ua)
      ? 'Android'
      : /iPhone|iPad/.test(ua)
        ? 'iOS'
        : /Mac OS X|Macintosh/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : '';
  return os ? `${browser} en ${os}` : browser;
}

function send(to: string, subject: string, mail: ReturnType<typeof simpleMail>) {
  return sendMail({ to, subject, ...mail }).catch((err) =>
    console.error(`No se pudo enviar el aviso «${subject}» a ${to}:`, err instanceof Error ? err.message : err),
  );
}

/** Ejecuta el aviso en segundo plano, solo si hay correo. */
function fire(task: () => Promise<unknown>) {
  background(
    async () => {
      if (await mailEnabled()) await task();
    },
    (err) => console.error('Error al preparar un aviso', err),
  );
}

/** Administradores que quieren este aviso, sin contar a los indicados (quien lo provoca, el afectado…). */
async function adminsWanting(key: NotificationKey, ...exceptIds: (string | undefined)[]) {
  const rows = await db
    .select({ id: users.id, email: users.email, name: users.name, role: users.role, notifications: users.notifications })
    .from(users)
    .where(eq(users.role, 'admin'));
  return rows.filter((u) => !exceptIds.includes(u.id) && wants(u, key));
}

type Person = { id: string; email: string; name: string; role: string; notifications: Record<string, boolean> | null };
type Access = { ip: string; userAgent?: string | null; requestUrl: string };

// ── Avisos ────────────────────────────────────────────────────────────────

/** Inicio de sesión: a la persona (si es un dispositivo nuevo) y a los admins que lo pidan. */
export function notifyLogin(user: Person, access: Access, newDevice: boolean) {
  fire(async () => {
    const s = await getSettings();
    const details: [string, string][] = [
      ['Cuándo', now()],
      ['Dispositivo', deviceLabel(access.userAgent)],
      ['IP', access.ip],
    ];
    if (newDevice && wants(user, 'newLogin')) {
      await send(
        user.email,
        `${s.instanceName}: nuevo inicio de sesión en tu cuenta`,
        simpleMail({
          title: 'Nuevo inicio de sesión',
          intro: `Hola, ${user.name}. Alguien ha entrado en tu cuenta de ${s.instanceName} desde un navegador o dispositivo que no teníamos visto.`,
          details,
          button: 'Abrir Estante',
          url: baseUrl(s, access.requestUrl),
          outro:
            'Si has sido tú, no hace falta que hagas nada. Si no, cambia tu contraseña cuanto antes y activa la verificación en dos pasos en Ajustes → Seguridad.',
        }),
      );
    }
    for (const admin of await adminsWanting('adminLogin', user.id)) {
      await send(
        admin.email,
        `${s.instanceName}: ${user.name} ha iniciado sesión`,
        simpleMail({
          title: 'Inicio de sesión',
          intro: `${user.name} (${user.email}) ha entrado en ${s.instanceName}.`,
          details: [...details, ['Dispositivo nuevo', newDevice ? 'Sí' : 'No']],
          outro: 'Puedes desactivar este aviso en Ajustes → Notificaciones.',
        }),
      );
    }
  });
}

/** Cambios de seguridad en la cuenta. `to` permite avisar a otra dirección (el correo antiguo). */
export function notifySecurity(user: Person, what: string, opts: { to?: string; by?: string; ip?: string } = {}) {
  fire(async () => {
    if (!wants(user, 'security')) return;
    const s = await getSettings();
    const details: [string, string][] = [['Cuándo', now()]];
    if (opts.by) details.push(['Hecho por', opts.by]);
    if (opts.ip) details.push(['IP', opts.ip]);
    await send(
      opts.to ?? user.email,
      `${s.instanceName}: ${what.charAt(0).toLowerCase()}${what.slice(1)}`,
      simpleMail({
        title: 'Cambio en tu cuenta',
        intro: `Hola, ${user.name}. ${what}.`,
        details,
        outro: opts.by
          ? 'Lo ha hecho un administrador. Si no lo esperabas, habla con él.'
          : 'Si no has sido tú, entra y cambia tu contraseña cuanto antes, o pide ayuda a un administrador.',
      }),
    );
  });
}

/** Cuenta nueva: a los administradores (menos a quien la ha creado). */
export function notifyNewMember(
  member: { id: string; name: string; email: string; role: string },
  how: string,
  byUserId?: string,
) {
  fire(async () => {
    const s = await getSettings();
    for (const admin of await adminsWanting('adminNewMember', byUserId, member.id)) {
      await send(
        admin.email,
        `${s.instanceName}: cuenta nueva de ${member.name}`,
        simpleMail({
          title: 'Cuenta nueva',
          intro: `Hay una cuenta nueva en ${s.instanceName}.`,
          details: [
            ['Nombre', member.name],
            ['Correo', member.email],
            ['Rol', member.role === 'admin' ? 'Administrador' : 'Miembro'],
            ['Cómo', how],
            ['Cuándo', now()],
          ],
          outro: 'La puedes gestionar en Ajustes → Equipo.',
        }),
      );
    }
  });
}

/** Una IP se queda bloqueada por demasiados intentos fallidos. */
export function notifyLoginBlocked(ip: string, email: string | undefined, minutes: number) {
  fire(async () => {
    const s = await getSettings();
    for (const admin of await adminsWanting('adminLoginBlocked')) {
      await send(
        admin.email,
        `${s.instanceName}: demasiados intentos de entrar`,
        simpleMail({
          title: 'Intentos de entrada bloqueados',
          intro: `Se han hecho muchos intentos fallidos de entrar en ${s.instanceName} desde la misma dirección. La hemos bloqueado ${minutes} minutos.`,
          details: [
            ['IP', ip],
            ['Último correo probado', email || '—'],
            ['Cuándo', now()],
          ],
          outro: 'Si se repite, revisa que el registro esté cerrado y que todo el equipo use contraseñas largas o el doble factor.',
        }),
      );
    }
  });
}

// ── Verificación del correo ───────────────────────────────────────────────

/** ¿Hay que verificar el correo para entrar? Solo si está activado y hay correo con el que hacerlo. */
export async function verificationRequired() {
  return (await getSettings()).requireEmailVerification && (await mailEnabled());
}

/** Manda el enlace para confirmar el correo. Lanza si no se puede enviar. */
export async function sendVerificationMail(user: { id: string; email: string; name: string }, requestUrl: string) {
  const s = await getSettings();
  const token = await createPasswordToken(user.id, 'verify');
  await sendMail({
    to: user.email,
    subject: `${s.instanceName}: confirma tu correo`,
    ...simpleMail({
      title: 'Confirma tu correo',
      intro: `Hola, ${user.name}. Para usar tu cuenta de ${s.instanceName} confirma que esta dirección es tuya.`,
      button: 'Confirmar correo',
      url: `${baseUrl(s, requestUrl)}/?verify=${token}`,
      outro: 'El enlace caduca en 7 días. Si no te has creado ninguna cuenta, ignora este correo.',
    }),
  });
}
