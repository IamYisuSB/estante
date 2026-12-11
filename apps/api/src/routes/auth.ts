import { validate } from '../lib/validate.js';
import { count, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { db } from '../db/index.js';
import { users } from '../db/schema.js';
import { env } from '../env.js';
import {
  checkLoginLimit,
  clearLoginAttempts,
  clientIp,
  createSession,
  destroySession,
  destroyUserSessions,
  hashPassword,
  registerFailedLogin,
  requireAuth,
  verifyPassword,
  type AppEnv,
} from '../lib/auth.js';

const email = z.email().transform((v) => v.trim().toLowerCase());

export const authRoutes = new Hono<AppEnv>()
  /** ¿Se puede crear cuenta? (la web lo usa para mostrar "Registrarse" o no) */
  .get('/status', async (c) => {
    const [{ value }] = await db.select({ value: count() }).from(users);
    return c.json({ registrationOpen: value === 0 || env.ALLOW_REGISTRATION });
  })

  /** Crea la cuenta. Solo se permite el primer usuario salvo ALLOW_REGISTRATION=true. */
  .post(
    '/register',
    validate(
      'json',
      z.object({ email, name: z.string().trim().min(1).max(80), password: z.string().min(8).max(200) }),
    ),
    async (c) => {
      const body = c.req.valid('json');
      const [{ value }] = await db.select({ value: count() }).from(users);
      if (value > 0 && !env.ALLOW_REGISTRATION) {
        throw new HTTPException(403, { message: 'El registro está cerrado' });
      }
      const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, body.email));
      if (existing) throw new HTTPException(409, { message: 'Ese email ya tiene cuenta' });

      const [user] = await db
        .insert(users)
        // La primera cuenta es la de administrador.
        .values({
          email: body.email,
          name: body.name,
          passwordHash: await hashPassword(body.password),
          role: value === 0 ? 'admin' : 'member',
        })
        .returning({ id: users.id, email: users.email, name: users.name, role: users.role });
      const token = await createSession(c, user!.id);
      return c.json({ user: user!, token }, 201);
    },
  )

  /** Devuelve el token (para la extensión) y además pone la cookie (para la web). */
  .post('/login', validate('json', z.object({ email, password: z.string().min(1) })), async (c) => {
    const ip = clientIp(c);
    checkLoginLimit(ip);
    const { email, password } = c.req.valid('json');
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      registerFailedLogin(ip);
      throw new HTTPException(401, { message: 'Email o contraseña incorrectos' });
    }
    clearLoginAttempts(ip);
    const token = await createSession(c, user.id);
    return c.json({ user: { id: user.id, email: user.email, name: user.name, role: user.role }, token });
  })

  .post('/logout', requireAuth, async (c) => {
    await destroySession(c, c.get('sessionId'));
    return c.body(null, 204);
  })

  .get('/me', requireAuth, (c) => c.json({ user: c.get('user') }))

  /** Cambiar tu nombre o tu contraseña (la actual es obligatoria para cambiarla). */
  .patch(
    '/me',
    requireAuth,
    validate(
      'json',
      z
        .object({
          name: z.string().trim().min(1).max(80).optional(),
          currentPassword: z.string().optional(),
          newPassword: z.string().min(8).max(200).optional(),
        })
        .refine((v) => !v.newPassword || v.currentPassword, { message: 'Falta la contraseña actual', path: ['currentPassword'] }),
    ),
    async (c) => {
      const me = c.get('user');
      const body = c.req.valid('json');
      const patch: Partial<typeof users.$inferInsert> = {};
      if (body.name) patch.name = body.name;
      if (body.newPassword) {
        const [row] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, me.id));
        if (!row || !(await verifyPassword(body.currentPassword!, row.hash))) {
          throw new HTTPException(400, { message: 'La contraseña actual no es correcta' });
        }
        patch.passwordHash = await hashPassword(body.newPassword);
      }
      if (!Object.keys(patch).length) return c.json({ user: me });
      const [user] = await db
        .update(users)
        .set(patch)
        .where(eq(users.id, me.id))
        .returning({ id: users.id, email: users.email, name: users.name, role: users.role });
      // Al cambiar la contraseña se cierran las demás sesiones (otros navegadores, la extensión…).
      if (body.newPassword) await destroyUserSessions(me.id, c.get('sessionId'));
      return c.json({ user: user! });
    },
  );
