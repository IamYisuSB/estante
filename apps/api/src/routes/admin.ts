import { and, count, eq, ne } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { db } from '../db/index.js';
import { bookmarks, users } from '../db/schema.js';
import { destroyUserSessions, hashPassword, requireAdmin, requireAuth, type AppEnv } from '../lib/auth.js';
import { validate } from '../lib/validate.js';

const email = z.email().transform((v) => v.trim().toLowerCase());
const role = z.enum(['admin', 'member']);
const idParam = validate('param', z.object({ id: z.uuid() }));

const publicUser = { id: users.id, email: users.email, name: users.name, role: users.role, createdAt: users.createdAt };

/** ¿Quedaría la instancia sin ningún administrador si este usuario deja de serlo? */
async function isLastAdmin(userId: string) {
  const [{ value }] = await db
    .select({ value: count() })
    .from(users)
    .where(and(eq(users.role, 'admin'), ne(users.id, userId)));
  return value === 0;
}

/** Gestión del equipo: solo administradores. Cada cuenta tiene su propia biblioteca privada. */
export const adminRoutes = new Hono<AppEnv>()
  .use(requireAuth, requireAdmin)

  .get('/users', async (c) => {
    const rows = await db
      .select({ ...publicUser, bookmarks: count(bookmarks.id) })
      .from(users)
      .leftJoin(bookmarks, eq(bookmarks.userId, users.id))
      .groupBy(users.id)
      .orderBy(users.createdAt);
    return c.json({ users: rows });
  })

  .post(
    '/users',
    validate(
      'json',
      z.object({
        email,
        name: z.string().trim().min(1).max(80),
        password: z.string().min(8).max(200),
        role: role.default('member'),
      }),
    ),
    async (c) => {
      const body = c.req.valid('json');
      const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, body.email));
      if (existing) throw new HTTPException(409, { message: 'Ese email ya tiene cuenta' });
      const [user] = await db
        .insert(users)
        .values({ email: body.email, name: body.name, role: body.role, passwordHash: await hashPassword(body.password) })
        .returning(publicUser);
      return c.json({ user: { ...user!, bookmarks: 0 } }, 201);
    },
  )

  .patch(
    '/users/:id',
    idParam,
    validate(
      'json',
      z.object({
        name: z.string().trim().min(1).max(80).optional(),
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
      const patch: Partial<typeof users.$inferInsert> = {};
      if (body.name) patch.name = body.name;
      if (body.role) patch.role = body.role;
      if (body.password) patch.passwordHash = await hashPassword(body.password);
      if (!Object.keys(patch).length) throw new HTTPException(400, { message: 'Nada que cambiar' });

      const [user] = await db.update(users).set(patch).where(eq(users.id, id)).returning(publicUser);
      if (!user) throw new HTTPException(404, { message: 'Usuario no encontrado' });
      // Contraseña restablecida: cerrar sus sesiones abiertas.
      if (body.password) await destroyUserSessions(id, id === c.get('user').id ? c.get('sessionId') : undefined);
      return c.json({ user });
    },
  )

  .delete('/users/:id', idParam, async (c) => {
    const { id } = c.req.valid('param');
    if (id === c.get('user').id) throw new HTTPException(400, { message: 'No puedes borrar tu propia cuenta' });
    // Borra también sus carpetas, marcadores, etiquetas y sesiones (en cascada).
    const deleted = await db.delete(users).where(eq(users.id, id)).returning({ id: users.id });
    if (!deleted.length) throw new HTTPException(404, { message: 'Usuario no encontrado' });
    return c.body(null, 204);
  });
