import { index, primaryKey, snakeCase, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './identity.ts';
import { workspaces } from './workspaces.ts';

export const presences = snakeCase.table(
  'presences',
  {
    instanceId: uuid().notNull(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.instanceId, table.workspaceId, table.userId] }),
    index().on(table.workspaceId),
    index().on(table.expiresAt),
  ],
);
