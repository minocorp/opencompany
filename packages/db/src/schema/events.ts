import { bigint, index, jsonb, primaryKey, snakeCase, text, uuid } from 'drizzle-orm/pg-core';
import { channels } from './chat.ts';
import { createdAt } from './columns.ts';
import { users } from './identity.ts';
import { workspaceRef, workspaces } from './workspaces.ts';

export const eventSequences = snakeCase.table('event_sequences', {
  workspaceId: uuid()
    .primaryKey()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  lastSeq: bigint({ mode: 'number' }).notNull(),
});

export const events = snakeCase.table(
  'events',
  {
    workspaceId: workspaceRef(),
    seq: bigint({ mode: 'number' }).notNull(),
    type: text().notNull(),
    actorId: uuid().references(() => users.id, { onDelete: 'set null' }),
    channelId: uuid().references(() => channels.id, { onDelete: 'cascade' }),
    recipientId: uuid().references(() => users.id, { onDelete: 'cascade' }),
    data: jsonb().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.seq] }),
    index().on(table.actorId),
    index().on(table.channelId),
    index().on(table.recipientId),
    index().on(table.createdAt),
  ],
);
