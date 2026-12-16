import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  primaryKey,
  snakeCase,
  text,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, id, timestamptz, updatedAt } from './columns.ts';
import { userRef, users, type StoredImage } from './identity.ts';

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

export const workspaceRef = () =>
  uuid()
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' });

export const members = snakeCase.table(
  'members',
  {
    workspaceId: workspaceRef(),
    userId: userRef(),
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
    workspaceId: workspaceRef(),
    role: invitedRole().notNull(),
    tokenHash: text().notNull().unique(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    expiresAt: timestamptz().notNull(),
    acceptedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    acceptedAt: timestamptz(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.workspaceId)],
);
