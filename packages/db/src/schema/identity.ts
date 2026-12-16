import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  jsonb,
  pgEnum,
  snakeCase,
  text,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, id, timestamptz, updatedAt } from './columns.ts';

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
    emailVerifiedAt: timestamptz(),
    avatar: jsonb().$type<StoredImage>(),
    statusEmoji: text(),
    statusText: text(),
    statusExpiresAt: timestamptz(),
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

export const userRef = () =>
  uuid()
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' });

export const sessions = snakeCase.table(
  'sessions',
  {
    id: id(),
    userId: userRef(),
    tokenHash: text().notNull().unique(),
    userAgent: text(),
    expiresAt: timestamptz().notNull(),
    lastSeenAt: timestamptz().notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.userId), index().on(table.expiresAt)],
);

export const identityProvider = pgEnum('identity_provider', ['google']);

export const userIdentities = snakeCase.table(
  'user_identities',
  {
    id: id(),
    userId: userRef(),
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
    userId: userRef(),
    tokenHash: text().notNull().unique(),
    expiresAt: timestamptz().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.userId)],
);

export const desktopSignIns = snakeCase.table(
  'desktop_sign_ins',
  {
    id: id(),
    userId: userRef(),
    codeHash: text().notNull().unique(),
    challenge: text().notNull(),
    expiresAt: timestamptz().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.userId)],
);

export const apiKeys = snakeCase.table(
  'api_keys',
  {
    id: id(),
    userId: userRef(),
    name: text().notNull(),
    preview: text().notNull(),
    tokenHash: text().notNull().unique(),
    lastUsedAt: timestamptz(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.userId)],
);
