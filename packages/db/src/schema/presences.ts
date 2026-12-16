import { index, primaryKey, snakeCase, uuid } from 'drizzle-orm/pg-core';
import { timestamptz } from './columns.ts';
import { userRef } from './identity.ts';
import { workspaceRef } from './workspaces.ts';

export const presences = snakeCase.table(
  'presences',
  {
    instanceId: uuid().notNull(),
    workspaceId: workspaceRef(),
    userId: userRef(),
    expiresAt: timestamptz().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.instanceId, table.workspaceId, table.userId] }),
    index().on(table.workspaceId),
    index().on(table.expiresAt),
  ],
);
