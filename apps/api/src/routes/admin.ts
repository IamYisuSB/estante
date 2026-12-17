import { randomBytes } from 'node:crypto';
import { and, count, eq, ne, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { db } from '../db/index.js';
import { bookmarks, users } from '../db/schema.js';
import {
  createPasswordToken,
  deletePasswordTokens,
  destroyUserSessions,
  hashPassword,
  requireAdmin,
  requireAuth,
  type AppEnv,
} from '../lib/auth.js';
import { buttonMail, mailEnabled, sendMail } from '../lib/mail.js';
import { notifyNewMember, notifySecurity, sendVerificationMail, verificationRequired } from '../lib/notify.js';
import { baseUrl, getSettings, publicSettings, updateSettings, type SmtpSettings } from '../lib/settings.js';
import { validate } from '../lib/validate.js';

const email = z.email().transform((v) => v.trim().toLowerCase());
const role = z.enum(['admin', 'member']);
const idParam = validate('param', z.object({ id: z.uuid() }));

const publicUser = {
  id: users.id,
  email: users.email,
  name: users.name,
  role: users.role,
  twoFactor: sql<boolean>`${users.totpEnabledAt} is not null`,
  emailVerified: sql<boolean>`${users.emailVerifiedAt} is not null`,
  createdAt: users.createdAt,
};

/** ¿Quedaría la instancia sin ningún administrador si este usuario deja de serlo? */
async function isLastAdmin(userId: string) {
  const [{ value }] = await db
    .select({ value: count() })
    .from(users)
    .where(and(eq(users.role, 'admin'), ne(users.id, userId)));
  return value === 0;
}

async function loadUser(id: string) {
  const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!user) throw new HTTPException(404, { message: 'Usuario no encontrado' });
  return user;
}

async function assertEmailFree(address: string, exceptId?: string) {
  const [taken] = await db
    .select({ id: users.id })
    .from(users)
    .where(exceptId ? and(eq(users.email, address), ne(users.id, exceptId)) : eq(users.email, address));
  if (taken) throw new HTTPException(409, { message: 'Ese email ya tiene cuenta' });
}

const smtpSchema = z.object({
  host: z.string().trim().min(1).max(255),
  port: z.coerce.number().int().min(1).max(65535),
  secure: z.boolean(),
  user: z.string().trim().max(255),
  /** Vacío = mantener la guardada. */
  pass: z.string().max(500),
  from: z.string().trim().min(3).max(255),
});

/** Si la contraseña SMTP llega vacía, se usa la que ya estaba guardada. */
async function withSavedPassword(smtp: SmtpSettings) {
  if (smtp.pass) return smtp;
  return { ...smtp, pass: (await getSettings()).smtp?.pass ?? '' };
}

/** Gestión del equipo y ajustes de la instancia: solo administradores. */
export const adminRoutes = new Hono<AppEnv>()
  .use(requireAuth, requireAdmin)

  // ── Equipo ───────────────────────────────────────────────────────────────

  .get('/users', async (c) => {
    const rows = await db
      .select({ ...publicUser, bookmarks: sql<number>`count(${bookmarks.id})::int` })
      .from(users)
      .leftJoin(bookmarks, and(eq(bookmarks.userId, users.id), sql`${bookmarks.deletedAt} is null`))
      .groupBy(users.id)
      .orderBy(users.createdAt);
    return c.json({ users: rows });
  })

  /**
   * Crea una cuenta. No hace falta contraseña si la elige la persona con un enlace:
   * `invite: true` se lo manda por correo (requiere correo configurado) y `link: true`
   * lo devuelve en `linkToken` para que el administrador se lo pase como quiera.
   */
  .post(
    '/users',
    validate(
      'json',
      z
        .object({
          email,
          name: z.string().trim().min(1).max(80),
          password: z.string().min(8).max(200).optional(),
          role: role.default('member'),
          invite: z.boolean().default(false),
          link: z.boolean().default(false),
        })
        .refine((v) => v.invite || v.link || v.password, { message: 'Falta la contraseña', path: ['password'] }),
    ),
    async (c) => {
      const body = c.req.valid('json');
      await assertEmailFree(body.email);
      if (body.invite && !(await mailEnabled())) {
        throw new HTTPException(400, { message: 'Configura antes el correo en Ajustes → Correo' });
      }
      // Invitación: contraseña aleatoria que nadie conoce hasta que use el enlace.
      const byLink = body.invite || body.link;
      const pw = byLink ? randomBytes(24).toString('base64url') : body.password!;
      // Con contraseña y verificación obligatoria, un miembro tiene que confirmar su correo.
      // Con invitación se confirma al usar el enlace.
      const verify = !byLink && body.role === 'member' && (await verificationRequired());
      const [user] = await db
        .insert(users)
        .values({
          email: body.email,
          name: body.name,
          role: body.role,
          passwordHash: await hashPassword(pw),
          emailVerifiedAt: byLink || verify ? null : new Date(),
        })
        .returning(publicUser);
      const admin = c.get('user');

      if (body.invite) {
        const s = await getSettings();
        const token = await createPasswordToken(user!.id, 'invite');
        try {
          await sendMail({
            to: body.email,
            subject: `${c.get('user').name} te ha invitado a ${s.instanceName}`,
            ...buttonMail({
              title: `Te damos la bienvenida a ${s.instanceName}`,
              intro: `Hola, ${body.name}. ${c.get('user').name} te ha creado una cuenta para guardar y ordenar tus marcadores. Elige tu contraseña para empezar.`,
              button: 'Elegir contraseña',
              url: `${baseUrl(s, c.req.url)}/?reset=${token}`,
              outro: `Entrarás con ${body.email}. El enlace caduca en 7 días.`,
            }),
          });
        } catch (err) {
          // Sin correo enviado la cuenta no sirve: se deshace.
          await db.delete(users).where(eq(users.id, user!.id));
          throw new HTTPException(502, { message: `No se pudo enviar la invitación: ${err instanceof Error ? err.message : err}` });
        }
      }
      const linkToken = body.link && !body.invite ? await createPasswordToken(user!.id, 'invite') : undefined;
      let verificationSent = false;
      if (verify) {
        verificationSent = await sendVerificationMail(user!, c.req.url).then(
          () => true,
          (err) => (console.error('No se pudo enviar la verificación', err), false),
        );
      }
      notifyNewMember(user!, byLink ? `Invitación de ${admin.name}` : `La ha añadido ${admin.name}`, admin.id);
      return c.json({ user: { ...user!, bookmarks: 0 }, invited: body.invite, verificationSent, linkToken }, 201);
    },
  )

  .patch(
    '/users/:id',
    idParam,
    validate(
      'json',
      z.object({
        name: z.string().trim().min(1).max(80).optional(),
        email: email.optional(),
        role: role.optional(),
        password: z.string().min(8).max(200).optional(),
      }),
    ),
    async (c) => {
      const { id } = c.req.valid('param');
      const body = c.req.valid('json');
      if (body.role === 'member' && (await isLastAdmin(id))) {
        throw new HTTPException(400, { message: 'Tiene que quedar al menos un administrador' });
      }
      if (body.email) await assertEmailFree(body.email, id);
      const before = await loadUser(id);
      const admin = c.get('user');
      const patch: Partial<typeof users.$inferInsert> = {};
      if (body.name) patch.name = body.name;
      // El correo que pone un administrador se da por bueno.
      if (body.email && body.email !== before.email) {
        patch.email = body.email;
        patch.emailVerifiedAt = new Date();
      }
      if (body.role) patch.role = body.role;
      if (body.password) patch.passwordHash = await hashPassword(body.password);
      if (!Object.keys(patch).length) throw new HTTPException(400, { message: 'Nada que cambiar' });

      const [user] = await db.update(users).set(patch).where(eq(users.id, id)).returning(publicUser);
      if (!user) throw new HTTPException(404, { message: 'Usuario no encontrado' });
      const self = id === admin.id;
      // Contraseña restablecida: cerrar sus sesiones abiertas.
      if (body.password) {
        await destroyUserSessions(id, self ? c.get('sessionId') : undefined);
        if (!self) notifySecurity(before, 'Un administrador ha cambiado la contraseña de tu cuenta', { by: admin.name });
      }
      if (patch.email && !self) {
        notifySecurity(before, `Un administrador ha cambiado el correo de tu cuenta a ${patch.email}`, {
          to: before.email,
          by: admin.name,
        });
      }
      return c.json({ user });
    },
  )

  /** Enlace de 24 horas para que la persona elija una contraseña nueva. La actual vale hasta que lo use. */
  .post('/users/:id/password-link', idParam, async (c) => {
    const user = await loadUser(c.req.valid('param').id);
    return c.json({ linkToken: await createPasswordToken(user.id, 'reset', 24) });
  })

  /** Quita el doble factor de una cuenta (p. ej. si ha perdido el móvil y los códigos). */
  .delete('/users/:id/2fa', idParam, async (c) => {
    const { id } = c.req.valid('param');
    const res = await db
      .update(users)
      .set({ totpSecret: null, totpEnabledAt: null, totpLastStep: null, recoveryCodes: null })
      .where(eq(users.id, id))
      .returning({ id: users.id });
    if (!res.length) throw new HTTPException(404, { message: 'Usuario no encontrado' });
    await destroyUserSessions(id, id === c.get('user').id ? c.get('sessionId') : undefined);
    if (id !== c.get('user').id) {
      notifySecurity(await loadUser(id), 'Un administrador ha quitado la verificación en dos pasos de tu cuenta', {
        by: c.get('user').name,
      });
    }
    return c.body(null, 204);
  })

  /** Da el correo por confirmado sin que la persona abra el enlace. */
  .post('/users/:id/verify', idParam, async (c) => {
    const { id } = c.req.valid('param');
    const [user] = await db
      .update(users)
      .set({ emailVerifiedAt: new Date() })
      .where(eq(users.id, id))
      .returning(publicUser);
    if (!user) throw new HTTPException(404, { message: 'Usuario no encontrado' });
    await deletePasswordTokens(id, ['verify']);
    return c.json({ user });
  })

  /** Vuelve a mandar el enlace para confirmar el correo. */
  .post('/users/:id/verification-email', idParam, async (c) => {
    const user = await loadUser(c.req.valid('param').id);
    if (user.emailVerifiedAt) throw new HTTPException(400, { message: 'Ese correo ya está confirmado' });
    if (!(await mailEnabled())) throw new HTTPException(400, { message: 'Configura antes el correo en Ajustes → Correo' });
    try {
      await sendVerificationMail(user, c.req.url);
    } catch (err) {
      throw new HTTPException(502, { message: `No se pudo enviar: ${err instanceof Error ? err.message : err}` });
    }
    return c.body(null, 204);
  })

  .delete('/users/:id', idParam, async (c) => {
    const { id } = c.req.valid('param');
    if (id === c.get('user').id) throw new HTTPException(400, { message: 'No puedes borrar tu propia cuenta' });
    // Borra también sus carpetas, marcadores, etiquetas y sesiones (en cascada).
    const deleted = await db.delete(users).where(eq(users.id, id)).returning({ id: users.id });
    if (!deleted.length) throw new HTTPException(404, { message: 'Usuario no encontrado' });
    return c.body(null, 204);
  })

  // ── Ajustes de la instancia ──────────────────────────────────────────────

  .get('/settings', async (c) => c.json({ settings: publicSettings(await getSettings()) }))

  .patch(
    '/settings',
    validate(
      'json',
      z.object({
        instanceName: z.string().trim().min(1).max(60).optional(),
        publicUrl: z
          .union([z.literal(''), z.url().max(300)])
          .transform((v) => v.replace(/\/+$/, ''))
          .optional(),
        registrationOpen: z.boolean().optional(),
        requireEmailVerification: z.boolean().optional(),
        /** null = quitar la configuración de correo */
        smtp: smtpSchema.nullable().optional(),
      }),
    ),
    async (c) => {
      const body = c.req.valid('json');
      const smtp = body.smtp ? await withSavedPassword(body.smtp) : body.smtp;
      const saved = await updateSettings({ ...body, smtp });
      return c.json({ settings: publicSettings(saved) });
    },
  )

  /** Manda un correo de prueba (con los datos del formulario, aunque aún no estén guardados). */
  .post(
    '/settings/test-email',
    validate('json', z.object({ to: email.optional(), smtp: smtpSchema.optional() })),
    async (c) => {
      const body = c.req.valid('json');
      const s = await getSettings();
      const to = body.to ?? c.get('user').email;
      try {
        await sendMail(
          {
            to,
            subject: `${s.instanceName}: correo de prueba`,
            text: `Si lees esto, el correo de ${s.instanceName} funciona.`,
          },
          body.smtp ? await withSavedPassword(body.smtp) : undefined,
        );
      } catch (err) {
        throw new HTTPException(502, { message: `No se pudo enviar: ${err instanceof Error ? err.message : err}` });
      }
      return c.json({ to });
    },
  );
