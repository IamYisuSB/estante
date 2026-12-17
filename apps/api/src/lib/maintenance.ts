/** Limpieza periódica: cada 6 horas en Docker y una vez al día en Netlify. */
import { and, eq, isNull, lt, notExists, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import { bookmarks, passwordTokens, sessions, users } from '../db/schema.js';
import { purgeTrash } from './bookmarks.js';
import { purgeHits } from './rate-limit.js';

const UNVERIFIED_DAYS = 30;

/**
 * Cuentas que nunca confirmaron su correo. Solo las que no tienen nada: quien cambia de correo
 * también queda sin confirmar, y su biblioteca no se toca.
 */
async function purgeUnverified() {
  const res = await db
    .delete(users)
    .where(
      and(
        eq(users.role, 'member'),
        isNull(users.emailVerifiedAt),
        lt(users.createdAt, sql`now() - make_interval(days => ${UNVERIFIED_DAYS})`),
        notExists(db.select({ x: sql`1` }).from(bookmarks).where(eq(bookmarks.userId, users.id))),
        notExists(db.select({ x: sql`1` }).from(sessions).where(eq(sessions.userId, users.id))),
      ),
    )
    .returning({ id: users.id });
  if (res.length) console.log(`Cuentas sin confirmar borradas: ${res.length}`);
}

export async function runMaintenance(opts: { purgeUnverified?: boolean } = {}) {
  await purgeTrash();
  await db.delete(sessions).where(lt(sessions.expiresAt, sql`now()`));
  await db.delete(passwordTokens).where(lt(passwordTokens.expiresAt, sql`now()`));
  await purgeHits();
  if (opts.purgeUnverified) await purgeUnverified();
}
