import { sql } from 'drizzle-orm';
import {
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

const tsvector = customType<{ data: string }>({
  dataType: () => 'tsvector',
});

const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export const users = pgTable('users', {
  id: uuid().primaryKey().defaultRandom(),
  email: text().notNull().unique(),
  name: text().notNull(),
  passwordHash: text().notNull(),
  /** 'admin' gestiona las cuentas; 'member' solo usa su biblioteca. */
  role: text({ enum: ['admin', 'member'] }).notNull().default('member'),
  /** Secreto TOTP (base32). Existe desde que empiezas a configurarlo; vale cuando totpEnabledAt no es null. */
  totpSecret: text(),
  totpEnabledAt: timestamp({ withTimezone: true }),
  /** Último intervalo de 30 s usado, para que un mismo código no sirva dos veces. */
  totpLastStep: integer(),
  /** Códigos de recuperación (SHA-256); cada uno sirve una vez. */
  recoveryCodes: text().array(),
  /** null = correo sin verificar (solo cuenta si la instancia exige verificarlo). */
  emailVerifiedAt: timestamp({ withTimezone: true }),
  /** Qué avisos por correo quiere recibir (lo que falte toma el valor por defecto). */
  notifications: jsonb().$type<Record<string, boolean>>(),
  createdAt: createdAt(),
});

/** Ajustes de la instancia (clave → valor JSON). Los gestiona un administrador. */
export const settings = pgTable('settings', {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  updatedAt: updatedAt(),
});

/** Contadores para frenar abusos (intentos de entrada, registros…). La clave dice qué y de quién. */
export const rateLimits = pgTable('rate_limits', {
  key: text().primaryKey(),
  count: integer().notNull(),
  resetAt: timestamp({ withTimezone: true }).notNull(),
});

/** Enlaces de un solo uso: elegir contraseña (olvido o invitación) o verificar el correo. El id es el SHA-256 del token. */
export const passwordTokens = pgTable(
  'password_tokens',
  {
    id: text().primaryKey(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text({ enum: ['reset', 'invite', 'verify'] }).notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId)],
);

/** Sesiones de la web (cookie) y de la extensión (bearer). El id es el SHA-256 del token. */
export const sessions = pgTable(
  'sessions',
  {
    id: text().primaryKey(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    userAgent: text(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId)],
);

/**
 * Árbol de carpetas. Las carpetas sin padre son las "colecciones"
 * (Diseño de producto, Desarrollo, Personal…).
 */
export const folders = pgTable(
  'folders',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    parentId: uuid().references((): AnyPgColumn => folders.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    icon: text(),
    position: integer().notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.userId, t.parentId)],
);

export const bookmarks = pgTable(
  'bookmarks',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** null = "Sin carpeta" */
    folderId: uuid().references(() => folders.id, { onDelete: 'set null' }),
    url: text().notNull(),
    domain: text().notNull(),
    title: text().notNull(),
    description: text(),
    faviconUrl: text(),
    imageUrl: text(),
    note: text(),
    archivedAt: timestamp({ withTimezone: true }),
    /** En la papelera desde esta fecha (se borra del todo a los 30 días). */
    deletedAt: timestamp({ withTimezone: true }),
    /** Última vez que abriste la página (lo anotan la extensión y la web). */
    lastVisitedAt: timestamp({ withTimezone: true }),
    visitCount: integer().notNull().default(0),
    metadataFetchedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    searchVector: tsvector().generatedAlwaysAs(
      sql`setweight(to_tsvector('spanish', coalesce(title, '')), 'A') ||
          setweight(to_tsvector('spanish', coalesce(description, '')), 'B') ||
          setweight(to_tsvector('spanish', coalesce(note, '')), 'B') ||
          setweight(to_tsvector('simple', coalesce(domain, '')), 'C')`,
    ),
  },
  (t) => [
    uniqueIndex().on(t.userId, t.url),
    index().on(t.userId, t.folderId),
    index().on(t.userId, t.createdAt),
    index().on(t.userId, t.lastVisitedAt),
    index().on(t.userId, t.deletedAt),
    index('bookmarks_search_idx').using('gin', t.searchVector),
  ],
);

export const tags = pgTable(
  'tags',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.userId, t.name)],
);

export const bookmarkTags = pgTable(
  'bookmark_tags',
  {
    bookmarkId: uuid()
      .notNull()
      .references(() => bookmarks.id, { onDelete: 'cascade' }),
    tagId: uuid()
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.bookmarkId, t.tagId] }), index().on(t.tagId)],
);

/** Fragmentos de texto resaltados en la página guardada. */
export const highlights = pgTable(
  'highlights',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    bookmarkId: uuid()
      .notNull()
      .references(() => bookmarks.id, { onDelete: 'cascade' }),
    text: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.bookmarkId)],
);
