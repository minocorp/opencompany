import { boolean, check, index, pgEnum, snakeCase, text, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { messages } from './chat.ts';
import { documents } from './documents.ts';
import { issues } from './issues.ts';
import { workspaceRef } from './workspaces.ts';
import { createdAt, id, timestamptz } from './columns.ts';
import { userRef, users } from './identity.ts';

export const pushPurpose = pgEnum('push_purpose', ['alerts', 'calls']);

export const pushSubscriptions = snakeCase.table(
  'push_subscriptions',
  {
    id: id(),
    userId: userRef(),
    endpoint: text().notNull().unique(),
    p256dh: text().notNull(),
    auth: text().notNull(),
    purpose: pushPurpose().notNull().default('alerts'),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.userId)],
);

export const desktopConnections = snakeCase.table(
  'desktop_connections',
  {
    id: uuid().primaryKey(),
    instanceId: uuid().notNull(),
    userId: userRef(),
    away: boolean().notNull().default(false),
    expiresAt: timestamptz().notNull(),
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
    workspaceId: workspaceRef(),
    userId: userRef(),
    actorId: uuid().references(() => users.id, { onDelete: 'set null' }),
    reason: text().$type<NotificationReason>().notNull(),
    messageId: uuid().references(() => messages.id, { onDelete: 'cascade' }),
    issueId: uuid().references(() => issues.id, { onDelete: 'cascade' }),
    documentId: uuid().references(() => documents.id, { onDelete: 'cascade' }),
    readAt: timestamptz(),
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
