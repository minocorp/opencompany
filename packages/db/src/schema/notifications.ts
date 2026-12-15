import { boolean, check, index, snakeCase, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { messages } from './chat.ts';
import { documents } from './documents.ts';
import { issues } from './issues.ts';
import { workspaces } from './workspaces.ts';
import { createdAt, id } from './columns.ts';
import { users } from './identity.ts';

export const pushSubscriptions = snakeCase.table(
  'push_subscriptions',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: text().notNull().unique(),
    p256dh: text().notNull(),
    auth: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.userId)],
);

export const desktopConnections = snakeCase.table(
  'desktop_connections',
  {
    id: uuid().primaryKey(),
    instanceId: uuid().notNull(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    away: boolean().notNull().default(false),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (table) => [index().on(table.userId), index().on(table.instanceId), index().on(table.expiresAt)],
);

export const settings = snakeCase.table('settings', {
  name: text().primaryKey(),
  value: text().notNull(),
});

export type NotificationReason = 'mention' | 'reply' | 'comment' | 'assigned' | 'page_mention';

export const notifications = snakeCase.table(
  'notifications',
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    actorId: uuid().references(() => users.id, { onDelete: 'set null' }),
    reason: text().$type<NotificationReason>().notNull(),
    messageId: uuid().references(() => messages.id, { onDelete: 'cascade' }),
    issueId: uuid().references(() => issues.id, { onDelete: 'cascade' }),
    documentId: uuid().references(() => documents.id, { onDelete: 'cascade' }),
    readAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    index().on(table.userId, table.workspaceId, table.id),
    index().on(table.messageId),
    check(
      'notifications_one_subject',
      sql`num_nonnulls(${table.messageId}, ${table.issueId}, ${table.documentId}) = 1`,
    ),
  ],
);
