import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  primaryKey,
  snakeCase,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, id, updatedAt } from './columns.ts';
import { users, type StoredImage } from './identity.ts';

export const memberRole = pgEnum('member_role', ['owner', 'admin', 'member']);

export const invitedRole = pgEnum('invited_role', ['admin', 'member']);

export const workspaces = snakeCase.table('workspaces', {
  id: id(),
  name: text().notNull(),
  slug: text().notNull().unique(),
  logo: jsonb().$type<StoredImage>(),
  transcriptsAllowed: boolean().notNull().default(true),
  transcriptRetentionDays: integer(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const members = snakeCase.table(
  'members',
  {
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: memberRole().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [primaryKey({ columns: [table.workspaceId, table.userId] }), index().on(table.userId)],
);

export const invitations = snakeCase.table(
  'invitations',
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    role: invitedRole().notNull(),
    tokenHash: text().notNull().unique(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    acceptedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    acceptedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.workspaceId)],
);
