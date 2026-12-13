import { index, snakeCase, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt } from './columns.ts';
import { users } from './identity.ts';
import { workspaces } from './workspaces.ts';

export const bots = snakeCase.table(
  'bots',
  {
    userId: uuid()
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    description: text().notNull().default(''),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.workspaceId)],
);
