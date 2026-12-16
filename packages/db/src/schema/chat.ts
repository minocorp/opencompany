import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  primaryKey,
  snakeCase,
  text,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { botCalls, runs, type JsonObject } from './bots.ts';
import { createdAt, id, timestamptz, updatedAt } from './columns.ts';
import { userRef, users, type StoredImage } from './identity.ts';
import { workspaceRef } from './workspaces.ts';

export const channelKind = pgEnum('channel_kind', [
  'public',
  'private',
  'direct',
  'issue',
  'document',
  'call',
]);

export const channelCategories = snakeCase.table(
  'channel_categories',
  {
    id: id(),
    workspaceId: workspaceRef(),
    name: text().notNull(),
    position: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.workspaceId, table.position)],
);

export const channels = snakeCase.table(
  'channels',
  {
    id: id(),
    workspaceId: workspaceRef(),
    kind: channelKind().notNull(),
    name: text(),
    topic: text().notNull().default(''),
    directKey: text(),
    categoryId: uuid().references(() => channelCategories.id, { onDelete: 'set null' }),
    position: text(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    archivedAt: timestamptz(),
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
    userId: userRef(),
    lastReadMessageId: uuid().references((): AnyPgColumn => messages.id, { onDelete: 'set null' }),
    muted: boolean().notNull().default(false),
    hidden: boolean().notNull().default(false),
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
    alsoInChannel: boolean().notNull().default(false),
    authorId: uuid().references(() => users.id, { onDelete: 'set null' }),
    webhookId: uuid().references((): AnyPgColumn => webhooks.id, { onDelete: 'set null' }),
    webhookSender: jsonb().$type<WebhookSender>(),
    callId: uuid().references((): AnyPgColumn => botCalls.id, { onDelete: 'set null' }),
    runId: uuid().references((): AnyPgColumn => runs.id, { onDelete: 'set null' }),
    body: text().notNull(),
    ui: jsonb().$type<JsonObject>(),
    app: jsonb().$type<JsonObject>(),
    uiRevision: integer().notNull().default(0),
    streaming: boolean().notNull().default(false),
    streamedAt: timestamptz(),
    interrupted: boolean().notNull().default(false),
    editedAt: timestamptz(),
    deletedAt: timestamptz(),
    createdAt: createdAt(),
  },
  (table) => [
    index().on(table.channelId, table.id),
    index().on(table.threadId, table.id),
    index().on(table.authorId),
    index().using('gin', table.body.op('gin_trgm_ops')),
    index('messages_streaming_index')
      .on(table.streamedAt)
      .where(sql`${table.streaming}`),
  ],
);

export const messageReactions = snakeCase.table(
  'message_reactions',
  {
    messageId: uuid()
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    userId: userRef(),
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
    userId: userRef(),
    readAt: timestamptz(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.messageId, table.userId] }),
    index().on(table.userId, table.messageId),
  ],
);

export type WebhookSender = { name?: string; avatarUrl?: string };

export const webhooks = snakeCase.table(
  'webhooks',
  {
    id: id(),
    channelId: uuid()
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    avatar: jsonb().$type<StoredImage>(),
    tokenHash: text().notNull(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    deletedAt: timestamptz(),
  },
  (table) => [index().on(table.channelId)],
);

export const ephemeralMessages = snakeCase.table(
  'ephemeral_messages',
  {
    id: id(),
    channelId: uuid()
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    threadId: uuid().references(() => messages.id, { onDelete: 'cascade' }),
    recipientId: userRef(),
    authorId: userRef(),
    callId: uuid().references((): AnyPgColumn => botCalls.id, { onDelete: 'set null' }),
    body: text().notNull(),
    ui: jsonb().$type<JsonObject>(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.recipientId, table.channelId), index().on(table.createdAt)],
);
