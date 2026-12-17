/** Contadores con caducidad en la base de datos: valen aunque haya varias instancias o se reinicie. */
import { and, eq, gt, lt, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import { rateLimits } from '../db/schema.js';

/** Suma uno y devuelve cuántos van en la ventana actual. */
export async function hit(key: string, windowMs: number) {
  const resetAt = new Date(Date.now() + windowMs);
  const expired = sql`${rateLimits.resetAt} < now()`;
  const [row] = await db
    .insert(rateLimits)
    .values({ key, count: 1, resetAt })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${expired} then 1 else ${rateLimits.count} + 1 end`,
        resetAt: sql`case when ${expired} then excluded.reset_at else ${rateLimits.resetAt} end`,
      },
    })
    .returning({ count: rateLimits.count });
  return row!.count;
}

export async function hits(key: string) {
  const [row] = await db
    .select({ count: rateLimits.count })
    .from(rateLimits)
    .where(and(eq(rateLimits.key, key), gt(rateLimits.resetAt, sql`now()`)));
  return row?.count ?? 0;
}

export async function clearHits(key: string) {
  await db.delete(rateLimits).where(eq(rateLimits.key, key));
}

export async function purgeHits() {
  await db.delete(rateLimits).where(lt(rateLimits.resetAt, sql`now()`));
}
