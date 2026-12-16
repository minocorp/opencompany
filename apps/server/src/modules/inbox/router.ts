import { and, count, desc, eq, inArray, isNull, lt, or } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { z } from 'zod';
import {
  channels,
  documents,
  issues,
  messages,
  notifications as table,
  teams,
} from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { authenticated } from '../../orpc/base.ts';
import { visibleTo } from '../channels/access.ts';
import { identifierOf } from '../issues/model.ts';
import { Message, messageColumns } from '../messages/model.ts';
import { requireMember } from '../workspaces/access.ts';
import { markNotificationsRead } from './model.ts';

const InboxItem = z.object({
  id: z.uuid(),
  reason: z.enum(['mention', 'reply', 'comment', 'assigned', 'page_mention']),
  actorId: z.uuid().nullable(),
  readAt: z.date().nullable(),
  createdAt: z.date(),
  message: Message.nullable(),
  issue: z.object({ id: z.uuid(), identifier: z.string(), title: z.string() }).nullable(),
  document: z.object({ id: z.uuid(), title: z.string(), icon: z.string().nullable() }).nullable(),
});

async function visibleMessages(db: Database, messageIds: string[], viewerId: string) {
  if (messageIds.length === 0) return new Map<string, z.infer<typeof Message>>();
  const rows = await db
    .select(messageColumns)
    .from(messages)
    .innerJoin(channels, eq(channels.id, messages.channelId))
    .where(and(inArray(messages.id, messageIds), isNull(messages.deletedAt), visibleTo(viewerId)));
  return new Map(rows.map((message) => [message.id, message]));
}

export const inbox = {
  list: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/workspaces/{workspaceId}/inbox',
        summary: 'List your notifications',
        description:
          'Mentions, replies in your threads, comments on your issues and pages, issues assigned to you and mentions in pages, newest first.',
      }),
    )
    .input(
      z.object({
        workspaceId: z.uuid(),
        status: z.enum(['unread', 'all']).default('unread'),
        before: z.uuid().optional(),
        limit: z.coerce.number().int().min(1).max(100).default(50),
      }),
    )
    .output(z.array(InboxItem))
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      const rows = await context.db
        .select({
          id: table.id,
          reason: table.reason,
          actorId: table.actorId,
          readAt: table.readAt,
          createdAt: table.createdAt,
          messageId: table.messageId,
          issue: { id: issues.id, identifier: identifierOf, title: issues.title },
          document: { id: documents.id, title: documents.title, icon: documents.icon },
        })
        .from(table)
        .leftJoin(issues, eq(issues.id, table.issueId))
        .leftJoin(teams, eq(teams.id, issues.teamId))
        .leftJoin(documents, eq(documents.id, table.documentId))
        .where(
          and(
            eq(table.userId, context.actor.id),
            eq(table.workspaceId, input.workspaceId),
            input.status === 'unread' ? isNull(table.readAt) : undefined,
            input.before ? lt(table.id, input.before) : undefined,
          ),
        )
        .orderBy(desc(table.id))
        .limit(input.limit);
      const found = await visibleMessages(
        context.db,
        rows.flatMap(({ messageId }) => (messageId ? [messageId] : [])),
        context.actor.id,
      );
      return rows.flatMap(({ messageId, issue, document, ...item }) => {
        const message = messageId ? found.get(messageId) : undefined;
        if (messageId && !message) return [];
        if (!messageId && !issue?.id && !document?.id) return [];
        return [
          {
            ...item,
            message: message ?? null,
            issue: issue?.id ? issue : null,
            document: document?.id ? document : null,
          },
        ];
      });
    }),

  unreadCount: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/workspaces/{workspaceId}/inbox/unread',
        summary: 'Count your unread notifications',
      }),
    )
    .input(z.object({ workspaceId: z.uuid() }))
    .output(z.object({ count: z.number().int() }))
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      const [row] = await context.db
        .select({ count: count() })
        .from(table)
        .leftJoin(messages, eq(messages.id, table.messageId))
        .leftJoin(channels, eq(channels.id, messages.channelId))
        .where(
          and(
            eq(table.userId, context.actor.id),
            eq(table.workspaceId, input.workspaceId),
            isNull(table.readAt),
            or(
              isNull(table.messageId),
              and(isNull(messages.deletedAt), visibleTo(context.actor.id)),
            ),
          ),
        );
      return { count: row?.count ?? 0 };
    }),

  markRead: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/workspaces/{workspaceId}/inbox/read',
        summary: 'Mark notifications as read',
        description: 'Leave out notificationIds to mark everything read.',
      }),
    )
    .input(
      z.object({
        workspaceId: z.uuid(),
        notificationIds: z.array(z.uuid()).min(1).max(100).optional(),
      }),
    )
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      await context.events.write(context.actor.id, (tx, emit) =>
        markNotificationsRead(
          tx,
          emit,
          input.workspaceId,
          context.actor.id,
          input.notificationIds ? and(inArray(table.id, input.notificationIds)) : undefined,
        ),
      );
    }),
};
