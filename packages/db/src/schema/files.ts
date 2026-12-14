import { index, integer, snakeCase, text, uuid } from 'drizzle-orm/pg-core';
import { messages } from './chat.ts';
import { documents } from './documents.ts';
import { createdAt, id } from './columns.ts';
import { users } from './identity.ts';
import { workspaces } from './workspaces.ts';

export const files = snakeCase.table(
  'files',
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    uploaderId: uuid().references(() => users.id, { onDelete: 'set null' }),
    messageId: uuid().references(() => messages.id, { onDelete: 'cascade' }),
    documentId: uuid().references(() => documents.id, { onDelete: 'set null' }),
    name: text().notNull(),
    contentType: text().notNull(),
    size: integer().notNull(),
    width: integer(),
    height: integer(),
    createdAt: createdAt(),
  },
  (table) => [
    index().on(table.messageId),
    index().on(table.documentId),
    index().on(table.uploaderId, table.createdAt),
  ],
);
