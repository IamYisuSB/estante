import { count, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import QRCode from 'qrcode';
import { z } from 'zod';
import { db } from '../db/index.js';
import { users } from '../db/schema.js';
import {
  checkLoginLimit,
  clearLoginAttempts,
  clientIp,
  createPasswordToken,
  createSession,
  deletePasswordTokens,
  destroySession,
  destroyUserSessions,
  findPasswordToken,
  hashPassword,
  registerFailedLogin,
  requireAuth,
  verifyPassword,
  type AppEnv,
} from '../lib/auth.js';
import { buttonMail, mailEnabled, sendMail } from '../lib/mail.js';
import { baseUrl, getSettings } from '../lib/settings.js';
import {
  generateRecoveryCodes,
  generateSecret,
  otpauthUri,
  useRecoveryCode,
  verifyTotp,
} from '../lib/totp.js';
import { validate } from '../lib/validate.js';

const email = z.email().transform((v) => v.trim().toLowerCase());
const password = z.string().min(8).max(200);

const publicUser = {
  id: users.id,
  email: users.email,
  name: users.name,
  role: users.role,
};
type UserRow = typeof users.$inferSelect;
const toAuthUser = (u: Pick<UserRow, 'id' | 'email' | 'name' | 'role' | 'totpEnabledAt'>) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  role: u.role,
  twoFactor: !!u.totpEnabledAt,
});

async function loadUser(id: string) {
  const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!user) throw new HTTPException(404, { message: 'Usuario no encontrado' });
  return user;
}

async function requirePassword(user: UserRow, given: string | undefined) {
  if (!given || !(await verifyPassword(given, user.passwordHash))) {
    // 400 y no 401: un 401 haría que la web cerrara la sesión.
    throw new HTTPException(400, { message: 'La contraseña actual no es correcta' });
  }
}

/**
 * Comprueba un código del segundo factor: de la app (6 dígitos) o de recuperación.
 * Si vale, lo gasta (guarda el intervalo usado o quita el código de recuperación).
 */
async function checkSecondFactor(user: UserRow, code: string) {
  if (!user.totpSecret || !user.totpEnabledAt) return false;
  const step = verifyTotp(user.totpSecret, code, user.totpLastStep);
  if (step !== null) {
    await db.update(users).set({ totpLastStep: step }).where(eq(users.id, user.id));
    return true;
  }
  const left = useRecoveryCode(user.recoveryCodes, code);
  if (left) {
    await db.update(users).set({ recoveryCodes: left }).where(eq(users.id, user.id));
    return true;
  }
  return false;
}

export const authRoutes = new Hono<AppEnv>()
  /** Lo que necesita la pantalla de inicio de sesión. */
  .get('/status', async (c) => {
    const [{ value }] = await db.select({ value: count() }).from(users);
    const s = await getSettings();
    return c.json({
      registrationOpen: value === 0 || s.registrationOpen,
      instanceName: s.instanceName,
      /** Hay correo configurado: se puede ofrecer "¿Olvidaste tu contraseña?". */
      mailEnabled: await mailEnabled(),
    });
  })

  /** Crea la cuenta. La primera es la de administrador; después, solo si el registro está abierto. */
  .post(
    '/register',
    validate('json', z.object({ email, name: z.string().trim().min(1).max(80), password })),
    async (c) => {
      const body = c.req.valid('json');
      const [{ value }] = await db.select({ value: count() }).from(users);
      if (value > 0 && !(await getSettings()).registrationOpen) {
        throw new HTTPException(403, { message: 'El registro está cerrado' });
      }
      const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, body.email));
      if (existing) throw new HTTPException(409, { message: 'Ese email ya tiene cuenta' });

      const [user] = await db
        .insert(users)
        .values({
          email: body.email,
          name: body.name,
          passwordHash: await hashPassword(body.password),
          role: value === 0 ? 'admin' : 'member',
        })
        .returning(publicUser);
      const token = await createSession(c, user!.id);
      return c.json({ user: { ...user!, twoFactor: false }, token }, 201);
    },
  )

  /**
   * Devuelve el token (para la extensión) y además pone la cookie (para la web).
   * Con doble factor activo hay que mandar también `code`; si falta, responde 401 con `twoFactor: true`.
   */
  .post(
    '/login',
    validate('json', z.object({ email, password: z.string().min(1), code: z.string().trim().max(40).optional() })),
    async (c) => {
      const ip = clientIp(c);
      checkLoginLimit(ip);
      const { email, password, code } = c.req.valid('json');
      const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
      if (!user || !(await verifyPassword(password, user.passwordHash))) {
        registerFailedLogin(ip);
        throw new HTTPException(401, { message: 'Email o contraseña incorrectos' });
      }
      if (user.totpEnabledAt) {
        if (!code) return c.json({ error: 'Escribe el código de tu app de autenticación', twoFactor: true }, 401);
        if (!(await checkSecondFactor(user, code))) {
          registerFailedLogin(ip);
          return c.json({ error: 'El código no es correcto', twoFactor: true }, 401);
        }
      }
      clearLoginAttempts(ip);
      const token = await createSession(c, user.id);
      return c.json({ user: toAuthUser(user), token });
    },
  )

  .post('/logout', requireAuth, async (c) => {
    await destroySession(c, c.get('sessionId'));
    return c.body(null, 204);
  })

  .get('/me', requireAuth, (c) => c.json({ user: c.get('user') }))

  /** Cambiar nombre, email o contraseña. El email y la contraseña piden la contraseña actual. */
  .patch(
    '/me',
    requireAuth,
    validate(
      'json',
      z.object({
        name: z.string().trim().min(1).max(80).optional(),
        email: email.optional(),
        currentPassword: z.string().optional(),
        newPassword: password.optional(),
      }),
    ),
    async (c) => {
      const me = await loadUser(c.get('user').id);
      const body = c.req.valid('json');
      const patch: Partial<typeof users.$inferInsert> = {};
      if (body.name && body.name !== me.name) patch.name = body.name;
      const emailChanged = body.email && body.email !== me.email;
      if (emailChanged || body.newPassword) await requirePassword(me, body.currentPassword);
      if (emailChanged) {
        const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.email, body.email!));
        if (taken) throw new HTTPException(409, { message: 'Ese email ya lo usa otra cuenta' });
        patch.email = body.email;
      }
      if (body.newPassword) patch.passwordHash = await hashPassword(body.newPassword);
      if (!Object.keys(patch).length) return c.json({ user: c.get('user') });

      const [user] = await db.update(users).set(patch).where(eq(users.id, me.id)).returning();
      // Al cambiar la contraseña se cierran las demás sesiones (otros navegadores, la extensión…).
      if (body.newPassword) await destroyUserSessions(me.id, c.get('sessionId'));
      return c.json({ user: toAuthUser(user!) });
    },
  )

  // ── Doble factor ─────────────────────────────────────────────────────────

  .get('/2fa', requireAuth, async (c) => {
    const me = await loadUser(c.get('user').id);
    return c.json({ enabled: !!me.totpEnabledAt, recoveryCodesLeft: me.recoveryCodes?.length ?? 0 });
  })

  /** Paso 1: genera un secreto nuevo (aún sin activar) y su QR. */
  .post('/2fa/setup', requireAuth, validate('json', z.object({ password: z.string() })), async (c) => {
    const me = await loadUser(c.get('user').id);
    await requirePassword(me, c.req.valid('json').password);
    if (me.totpEnabledAt) throw new HTTPException(400, { message: 'El doble factor ya está activado' });
    const secret = generateSecret();
    await db.update(users).set({ totpSecret: secret, totpLastStep: null }).where(eq(users.id, me.id));
    const uri = otpauthUri(secret, me.email, (await getSettings()).instanceName || 'Estante');
    const qr = await QRCode.toString(uri, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
    return c.json({ secret, uri, qr });
  })

  /** Paso 2: con un código de la app se activa y se dan los códigos de recuperación (una sola vez). */
  .post('/2fa/enable', requireAuth, validate('json', z.object({ code: z.string().trim() })), async (c) => {
    const me = await loadUser(c.get('user').id);
    if (me.totpEnabledAt) throw new HTTPException(400, { message: 'El doble factor ya está activado' });
    if (!me.totpSecret) throw new HTTPException(400, { message: 'Empieza la configuración otra vez' });
    const step = verifyTotp(me.totpSecret, c.req.valid('json').code, null);
    if (step === null) throw new HTTPException(400, { message: 'El código no es correcto. Mira la hora del móvil y prueba otra vez.' });
    const { codes, hashes } = generateRecoveryCodes();
    await db
      .update(users)
      .set({ totpEnabledAt: new Date(), totpLastStep: step, recoveryCodes: hashes })
      .where(eq(users.id, me.id));
    // Por seguridad, fuera las demás sesiones abiertas.
    await destroyUserSessions(me.id, c.get('sessionId'));
    return c.json({ recoveryCodes: codes });
  })

  .post(
    '/2fa/disable',
    requireAuth,
    validate('json', z.object({ password: z.string(), code: z.string().trim() })),
    async (c) => {
      const me = await loadUser(c.get('user').id);
      const body = c.req.valid('json');
      await requirePassword(me, body.password);
      if (!(await checkSecondFactor(me, body.code))) throw new HTTPException(400, { message: 'El código no es correcto' });
      await db
        .update(users)
        .set({ totpSecret: null, totpEnabledAt: null, totpLastStep: null, recoveryCodes: null })
        .where(eq(users.id, me.id));
      return c.body(null, 204);
    },
  )

  .post('/2fa/recovery-codes', requireAuth, validate('json', z.object({ password: z.string() })), async (c) => {
    const me = await loadUser(c.get('user').id);
    await requirePassword(me, c.req.valid('json').password);
    if (!me.totpEnabledAt) throw new HTTPException(400, { message: 'Activa antes el doble factor' });
    const { codes, hashes } = generateRecoveryCodes();
    await db.update(users).set({ recoveryCodes: hashes }).where(eq(users.id, me.id));
    return c.json({ recoveryCodes: codes });
  })

  // ── Contraseña olvidada e invitaciones ───────────────────────────────────

  /** Manda un enlace para elegir contraseña. Responde igual exista o no la cuenta. */
  .post('/forgot', validate('json', z.object({ email })), async (c) => {
    const ip = clientIp(c);
    checkLoginLimit(ip);
    registerFailedLogin(ip); // cuenta como intento, para que no se pueda usar para mandar spam
    if (!(await mailEnabled())) throw new HTTPException(400, { message: 'Este servidor no tiene el correo configurado' });
    const [user] = await db.select().from(users).where(eq(users.email, c.req.valid('json').email)).limit(1);
    if (user) {
      const s = await getSettings();
      const token = await createPasswordToken(user.id, 'reset');
      const url = `${baseUrl(s, c.req.url)}/?reset=${token}`;
      await sendMail({
        to: user.email,
        subject: `${s.instanceName}: elige una contraseña nueva`,
        ...buttonMail({
          title: 'Contraseña nueva',
          intro: `Hola, ${user.name}. Alguien (seguramente tú) ha pedido cambiar la contraseña de tu cuenta de ${s.instanceName}.`,
          button: 'Elegir contraseña',
          url,
          outro: 'El enlace caduca en una hora. Si no lo has pedido tú, ignora este correo: tu contraseña sigue igual.',
        }),
      }).catch((err) => console.error('No se pudo enviar el correo de contraseña', err));
    }
    return c.body(null, 204);
  })

  /** Para la pantalla del enlace: ¿sigue valiendo? */
  .get('/reset/:token', async (c) => {
    const row = await findPasswordToken(c.req.param('token'));
    if (!row) throw new HTTPException(404, { message: 'El enlace ha caducado o ya se ha usado' });
    return c.json({ email: row.email, name: row.name, kind: row.kind });
  })

  .post('/reset', validate('json', z.object({ token: z.string().min(10), password })), async (c) => {
    const { token, password: pw } = c.req.valid('json');
    const row = await findPasswordToken(token);
    if (!row) throw new HTTPException(400, { message: 'El enlace ha caducado o ya se ha usado' });
    await db.update(users).set({ passwordHash: await hashPassword(pw) }).where(eq(users.id, row.userId));
    await deletePasswordTokens(row.userId);
    await destroyUserSessions(row.userId);
    return c.json({ email: row.email });
  });
