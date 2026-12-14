import { sql } from 'drizzle-orm';
import { check, index, snakeCase, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { channels } from './chat.ts';
import { createdAt, id } from './columns.ts';
import { documents } from './documents.ts';
import { users } from './identity.ts';
import { issues } from './issues.ts';
import { workspaces } from './workspaces.ts';

export const favorites = snakeCase.table(
  'favorites',
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    channelId: uuid().references(() => channels.id, { onDelete: 'cascade' }),
    documentId: uuid().references(() => documents.id, { onDelete: 'cascade' }),
    issueId: uuid().references(() => issues.id, { onDelete: 'cascade' }),
    position: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index().on(table.userId, table.workspaceId, table.position),
    uniqueIndex().on(table.userId, table.channelId),
    uniqueIndex().on(table.userId, table.documentId),
    uniqueIndex().on(table.userId, table.issueId),
    check(
      'favorites_target_check',
      sql`num_nonnulls(${table.channelId}, ${table.documentId}, ${table.issueId}) = 1`,
    ),
  ],
);
