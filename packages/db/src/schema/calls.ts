import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgEnum,
  primaryKey,
  snakeCase,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { channels, messages } from './chat.ts';
import { createdAt, id, timestamptz, updatedAt } from './columns.ts';
import { userRef, users } from './identity.ts';
import { workspaceRef } from './workspaces.ts';

export const callLinks = snakeCase.table(
  'call_links',
  {
    id: id(),
    workspaceId: workspaceRef(),
    code: text().notNull().unique(),
    title: text().notNull(),
    guestsAllowed: boolean().notNull().default(true),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    deletedAt: timestamptz(),
  },
  (table) => [index().on(table.workspaceId)],
);

export const calls = snakeCase.table(
  'calls',
  {
    id: id(),
    workspaceId: workspaceRef(),
    channelId: uuid().references(() => channels.id, { onDelete: 'cascade' }),
    linkId: uuid().references(() => callLinks.id, { onDelete: 'cascade' }),
    chatChannelId: uuid()
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    cardMessageId: uuid().references(() => messages.id, { onDelete: 'set null' }),
    startedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    startedAt: createdAt(),
    endedAt: timestamptz(),
  },
  (table) => [
    uniqueIndex('calls_active_channel_index')
      .on(table.channelId)
      .where(sql`${table.endedAt} is null`),
    uniqueIndex('calls_active_link_index')
      .on(table.linkId)
      .where(sql`${table.endedAt} is null`),
    index().on(table.cardMessageId),
    index().on(table.workspaceId, table.endedAt),
    check('calls_place_check', sql`(${table.channelId} is null) <> (${table.linkId} is null)`),
  ],
);

export const callParticipants = snakeCase.table(
  'call_participants',
  {
    callId: uuid()
      .notNull()
      .references(() => calls.id, { onDelete: 'cascade' }),
    userId: userRef(),
    joinedAt: createdAt(),
    leftAt: timestamptz(),
  },
  (table) => [primaryKey({ columns: [table.callId, table.userId] }), index().on(table.userId)],
);

export const joinRequestStatus = pgEnum('join_request_status', ['pending', 'admitted', 'denied']);

export const callJoinRequests = snakeCase.table(
  'call_join_requests',
  {
    id: id(),
    linkId: uuid()
      .notNull()
      .references(() => callLinks.id, { onDelete: 'cascade' }),
    callId: uuid().references(() => calls.id, { onDelete: 'cascade' }),
    userId: userRef(),
    status: joinRequestStatus().notNull().default('pending'),
    decidedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    decidedAt: timestamptz(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.linkId, table.status), index().on(table.userId)],
);

export const callBots = snakeCase.table(
  'call_bots',
  {
    callId: uuid()
      .notNull()
      .references(() => calls.id, { onDelete: 'cascade' }),
    botId: userRef(),
    invitedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    listening: boolean().notNull().default(true),
    muted: boolean().notNull().default(false),
    removedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    removedAt: timestamptz(),
    invitedAt: createdAt(),
  },
  (table) => [primaryKey({ columns: [table.callId, table.botId] }), index().on(table.botId)],
);

export const callTranscripts = snakeCase.table(
  'call_transcripts',
  {
    callId: uuid()
      .notNull()
      .references(() => calls.id, { onDelete: 'cascade' }),
    segmentId: text().notNull(),
    botId: userRef(),
    speakerId: uuid().references(() => users.id, { onDelete: 'set null' }),
    text: text().notNull(),
    final: boolean().notNull(),
    startedAt: timestamptz().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ columns: [table.callId, table.segmentId] }),
    index().on(table.callId, table.startedAt),
    index().on(table.createdAt),
  ],
);
