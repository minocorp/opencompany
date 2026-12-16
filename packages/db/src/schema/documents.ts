import { sql } from 'drizzle-orm';
import {
  bigint,
  bytea,
  index,
  primaryKey,
  snakeCase,
  text,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { channels } from './chat.ts';
import { createdAt, id, timestamptz } from './columns.ts';
import { userRef, users } from './identity.ts';
import { workspaceRef } from './workspaces.ts';

export const documents = snakeCase.table(
  'documents',
  {
    id: id(),
    workspaceId: workspaceRef(),
    parentId: uuid().references((): AnyPgColumn => documents.id, { onDelete: 'cascade' }),
    position: text().notNull(),
    title: text().notNull().default(''),
    icon: text(),
    state: bytea(),
    text: text().notNull().default(''),
    channelId: uuid()
      .notNull()
      .unique()
      .references(() => channels.id),
    creatorId: uuid().references(() => users.id, { onDelete: 'set null' }),
    editorId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: timestamptz().notNull().defaultNow(),
  },
  (table) => [
    index().on(table.workspaceId, table.parentId, table.position),
    index().using('gin', table.title.op('gin_trgm_ops')),
    index().using('gin', table.text.op('gin_trgm_ops')),
  ],
);

export const documentUpdates = snakeCase.table(
  'document_updates',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    documentId: uuid()
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    update: bytea().notNull(),
    userId: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.documentId, table.id)],
);

export const documentVersions = snakeCase.table(
  'document_versions',
  {
    id: id(),
    documentId: uuid()
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    state: bytea().notNull(),
    editorIds: uuid()
      .array()
      .notNull()
      .default(sql`'{}'`),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.documentId, table.createdAt)],
);

export const documentMentions = snakeCase.table(
  'document_mentions',
  {
    documentId: uuid()
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    userId: userRef(),
  },
  (table) => [primaryKey({ columns: [table.documentId, table.userId] })],
);
