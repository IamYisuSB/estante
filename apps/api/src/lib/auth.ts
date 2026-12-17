import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { and, count, eq, gt, inArray, ne, sql } from 'drizzle-orm';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import { db } from '../db/index.js';
import { passwordTokens, sessions, users } from '../db/schema.js';
import { isProd } from '../env.js';
import { clearHits, hit, hits } from './rate-limit.js';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export const SESSION_COOKIE = 'estante_session';
const SESSION_DAYS = 90;

export type Role = 'admin' | 'member';
export type AuthUser = { id: string; email: string; name: string; role: Role; twoFactor: boolean };
export type AppEnv = { Variables: { user: AuthUser; sessionId: string } };

// ── Contraseñas ────────────────────────────────────────────────────────────

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [algo, saltB64, hashB64] = stored.split('$');
  if (algo !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length);
  return timingSafeEqual(actual, expected);
}

// ── Sesiones ───────────────────────────────────────────────────────────────

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export async function createSession(c: Context, userId: string) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await db.insert(sessions).values({
    id: hashToken(token),
    userId,
    userAgent: c.req.header('user-agent')?.slice(0, 300),
    expiresAt,
  });
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'Lax',
    path: '/',
    expires: expiresAt,
  });
  return token;
}

export async function destroySession(c: Context, sessionId: string) {
  await db.delete(sessions).where(eq(sessions.id, sessionId));
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
}

/** Lee el token del header `Authorization: Bearer …` (extensión) o de la cookie (web). */
function readToken(c: Context) {
  const header = c.req.header('authorization');
  if (header?.toLowerCase().startsWith('bearer ')) return header.slice(7).trim();
  return getCookie(c, SESSION_COOKIE);
}

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const token = readToken(c);
  if (!token) throw new HTTPException(401, { message: 'No autenticado' });

  const id = hashToken(token);
  const [row] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      twoFactor: sql<boolean>`${users.totpEnabledAt} is not null`,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, id), gt(sessions.expiresAt, new Date())))
    .limit(1);
  if (!row) throw new HTTPException(401, { message: 'Sesión caducada' });

  c.set('user', row);
  c.set('sessionId', id);
  await next();
});

/** Solo administradores (usar después de requireAuth). */
export const requireAdmin = createMiddleware<AppEnv>(async (c, next) => {
  if (c.get('user').role !== 'admin') throw new HTTPException(403, { message: 'Solo para administradores' });
  await next();
});

/** ¿Quedaría la instancia sin ningún administrador si este usuario deja de serlo? */
export async function isLastAdmin(userId: string) {
  const [row] = await db
    .select({ value: count() })
    .from(users)
    .where(and(eq(users.role, 'admin'), ne(users.id, userId)));
  return row!.value === 0;
}

/** Cierra todas las sesiones de un usuario, menos la indicada (p. ej. al cambiar la contraseña). */
export async function destroyUserSessions(userId: string, exceptSessionId?: string) {
  await db
    .delete(sessions)
    .where(exceptSessionId ? and(eq(sessions.userId, userId), ne(sessions.id, exceptSessionId)) : eq(sessions.userId, userId));
}

// ── Enlaces para elegir contraseña (olvido / invitación) ──────────────────

export type TokenKind = 'reset' | 'invite' | 'verify';
const TOKEN_HOURS: Record<TokenKind, number> = { reset: 1, invite: 7 * 24, verify: 7 * 24 };
/** Los de contraseña se sustituyen entre sí; el de verificar el correo va aparte. */
const tokenGroup = (kind: TokenKind): TokenKind[] => (kind === 'verify' ? ['verify'] : ['reset', 'invite']);

export async function createPasswordToken(userId: string, kind: TokenKind, hours = TOKEN_HOURS[kind]) {
  const token = randomBytes(32).toString('base64url');
  // Solo vale el último enlace de cada tipo.
  await db
    .delete(passwordTokens)
    .where(and(eq(passwordTokens.userId, userId), inArray(passwordTokens.kind, tokenGroup(kind))));
  await db.insert(passwordTokens).values({
    id: hashToken(token),
    userId,
    kind,
    expiresAt: new Date(Date.now() + hours * 60 * 60 * 1000),
  });
  return token;
}

/** Datos del enlace si sigue valiendo (no lo gasta). */
export async function findPasswordToken(token: string, kinds: TokenKind[] = ['reset', 'invite']) {
  const [row] = await db
    .select({ userId: passwordTokens.userId, kind: passwordTokens.kind, email: users.email, name: users.name })
    .from(passwordTokens)
    .innerJoin(users, eq(users.id, passwordTokens.userId))
    .where(
      and(
        eq(passwordTokens.id, hashToken(token)),
        gt(passwordTokens.expiresAt, new Date()),
        inArray(passwordTokens.kind, kinds),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function deletePasswordTokens(userId: string, kinds?: TokenKind[]) {
  await db
    .delete(passwordTokens)
    .where(kinds ? and(eq(passwordTokens.userId, userId), inArray(passwordTokens.kind, kinds)) : eq(passwordTokens.userId, userId));
}

// ── Límite de intentos de login ───────────────────────────────────────────

const MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000;
const loginKey = (ip: string) => `login:${ip}`;

export function clientIp(c: Context) {
  return c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || c.req.header('x-real-ip') || 'local';
}

export async function checkLoginLimit(ip: string) {
  if ((await hits(loginKey(ip))) >= MAX_ATTEMPTS) {
    throw new HTTPException(429, { message: 'Demasiados intentos, prueba más tarde' });
  }
}

/** Anota un fallo. Devuelve true justo cuando esa IP queda bloqueada. */
export async function registerFailedLogin(ip: string) {
  return (await hit(loginKey(ip), WINDOW_MS)) === MAX_ATTEMPTS;
}

export const LOGIN_BLOCK_MINUTES = WINDOW_MS / 60_000;

export const clearLoginAttempts = (ip: string) => clearHits(loginKey(ip));
