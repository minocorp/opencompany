import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgEnum,
  primaryKey,
  snakeCase,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { createdAt, id, updatedAt } from './columns.ts';
import { users } from './identity.ts';
import { workspaces } from './workspaces.ts';

export const channelKind = pgEnum('channel_kind', [
  'public',
  'private',
  'direct',
  'issue',
  'document',
]);

export const channels = snakeCase.table(
  'channels',
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    kind: channelKind().notNull(),
    name: text(),
    topic: text().notNull().default(''),
    directKey: text(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    archivedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex().on(table.workspaceId, table.name),
    uniqueIndex().on(table.workspaceId, table.directKey),
    check(
      'channels_kind_check',
      sql`(${table.kind} = 'direct') = (${table.name} is null) and (${table.kind} = 'direct') = (${table.directKey} is not null)`,
    ),
  ],
);

export const channelMembers = snakeCase.table(
  'channel_members',
  {
    channelId: uuid()
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    lastReadMessageId: uuid().references((): AnyPgColumn => messages.id, { onDelete: 'set null' }),
    muted: boolean().notNull().default(false),
    joinedAt: createdAt(),
  },
  (table) => [primaryKey({ columns: [table.channelId, table.userId] }), index().on(table.userId)],
);

export const messages = snakeCase.table(
  'messages',
  {
    id: id(),
    channelId: uuid()
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    threadId: uuid().references((): AnyPgColumn => messages.id, { onDelete: 'cascade' }),
    authorId: uuid().references(() => users.id, { onDelete: 'set null' }),
    body: text().notNull(),
    editedAt: timestamp({ withTimezone: true }),
    deletedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    index().on(table.channelId, table.id),
    index().on(table.threadId, table.id),
    index().using('gin', table.body.op('gin_trgm_ops')),
  ],
);

export const messageReactions = snakeCase.table(
  'message_reactions',
  {
    messageId: uuid()
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    emoji: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [primaryKey({ columns: [table.messageId, table.userId, table.emoji] })],
);

export const mentions = snakeCase.table(
  'mentions',
  {
    messageId: uuid()
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    readAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.messageId, table.userId] }),
    index().on(table.userId, table.messageId),
  ],
);
