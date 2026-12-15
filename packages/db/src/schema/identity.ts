import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  jsonb,
  pgEnum,
  snakeCase,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, id, updatedAt } from './columns.ts';

export type StoredImage = { id: string; contentType: string; size: number };

export const userKind = pgEnum('user_kind', ['human', 'bot', 'guest']);

export const users = snakeCase.table(
  'users',
  {
    id: id(),
    kind: userKind().notNull(),
    name: text().notNull(),
    email: text().unique(),
    passwordHash: text(),
    emailVerifiedAt: timestamp({ withTimezone: true }),
    avatar: jsonb().$type<StoredImage>(),
    statusEmoji: text(),
    statusText: text(),
    statusExpiresAt: timestamp({ withTimezone: true }),
    timeZone: text(),
    timeZoneAutomatic: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check(
      'users_credentials_check',
      sql`(${table.kind} = 'human' and ${table.email} is not null) or (${table.kind} <> 'human' and ${table.email} is null and ${table.passwordHash} is null)`,
    ),
  ],
);

export const sessions = snakeCase.table(
  'sessions',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text().notNull().unique(),
    userAgent: text(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    lastSeenAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.userId)],
);

export const identityProvider = pgEnum('identity_provider', ['google']);

export const userIdentities = snakeCase.table(
  'user_identities',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: identityProvider().notNull(),
    subject: text().notNull(),
    email: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    unique().on(table.provider, table.subject),
    unique().on(table.userId, table.provider),
  ],
);

export const passwordResets = snakeCase.table(
  'password_resets',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text().notNull().unique(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.userId)],
);

export const desktopSignIns = snakeCase.table(
  'desktop_sign_ins',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    codeHash: text().notNull().unique(),
    challenge: text().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.userId)],
);

export const apiKeys = snakeCase.table(
  'api_keys',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    preview: text().notNull(),
    tokenHash: text().notNull().unique(),
    lastUsedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.userId)],
);
