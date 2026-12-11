/**
 * Comandos de mantenimiento, para usar dentro del contenedor:
 *
 *   docker compose exec app node dist/cli.js create-admin --email tu@correo.com --name "Tu nombre"
 *   docker compose exec app node dist/cli.js reset-password --email tu@correo.com
 *   docker compose exec app node dist/cli.js disable-2fa --email tu@correo.com
 *
 * La contraseña se lee de la variable ESTANTE_PASSWORD o, si no está, de la entrada estándar.
 */
import { createInterface } from 'node:readline';
import { eq } from 'drizzle-orm';
import { client, db, runMigrations } from './db/index.js';
import { users } from './db/schema.js';
import { destroyUserSessions, hashPassword } from './lib/auth.js';

const [command, ...rest] = process.argv.slice(2);
const flag = (name: string) => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : undefined;
};

function fail(message: string): never {
  console.error(`Error: ${message}`);
  process.exit(1);
}

async function readPassword() {
  if (process.env.ESTANTE_PASSWORD) return process.env.ESTANTE_PASSWORD;
  if (process.stdin.isTTY) process.stdout.write('Contraseña (mín. 8 caracteres): ');
  const rl = createInterface({ input: process.stdin, terminal: false });
  for await (const line of rl) {
    rl.close();
    return line.trim();
  }
  return '';
}

async function main() {
  if (command !== 'create-admin' && command !== 'reset-password' && command !== 'disable-2fa') {
    console.log(
      'Uso:\n  node dist/cli.js create-admin --email <email> [--name <nombre>]\n  node dist/cli.js reset-password --email <email>\n  node dist/cli.js disable-2fa --email <email>',
    );
    process.exit(command ? 1 : 0);
  }
  const email = flag('email')?.trim().toLowerCase();
  if (!email || !/^[^@\s]+@[^@\s]+$/.test(email)) fail('Falta --email o no es válido');

  if (command === 'disable-2fa') {
    await runMigrations();
    const res = await db
      .update(users)
      .set({ totpSecret: null, totpEnabledAt: null, totpLastStep: null, recoveryCodes: null })
      .where(eq(users.email, email))
      .returning({ id: users.id });
    if (!res.length) fail(`No existe ninguna cuenta con ${email}`);
    console.log(`Doble factor desactivado para ${email}.`);
    return;
  }
  const password = await readPassword();
  if (password.length < 8) fail('La contraseña debe tener al menos 8 caracteres');

  await runMigrations();
  const [existing] = await db.select({ id: users.id, emailVerifiedAt: users.emailVerifiedAt }).from(users).where(eq(users.email, email));
  const passwordHash = await hashPassword(password);

  if (command === 'reset-password') {
    if (!existing) fail(`No existe ninguna cuenta con ${email}`);
    await db.update(users).set({ passwordHash }).where(eq(users.id, existing.id));
    await destroyUserSessions(existing.id);
    console.log(`Contraseña cambiada para ${email}.`);
  } else if (existing) {
    await db.update(users).set({ passwordHash, role: 'admin', emailVerifiedAt: existing.emailVerifiedAt ?? new Date() }).where(eq(users.id, existing.id));
    await destroyUserSessions(existing.id);
    console.log(`${email} ya existía: ahora es administrador y tiene la contraseña nueva.`);
  } else {
    await db.insert(users).values({ email, name: flag('name')?.trim() || email.split('@')[0]!, passwordHash, role: 'admin', emailVerifiedAt: new Date() });
    console.log(`Cuenta de administrador creada: ${email}`);
  }
}

try {
  await main();
} finally {
  await client.end();
}
