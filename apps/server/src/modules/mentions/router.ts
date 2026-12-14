import { and, desc, eq, inArray, isNotNull, isNull, lt, or } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { z } from 'zod';
import {
  channelMembers,
  channels,
  mentions as table,
  messages,
  notifications,
} from '@opencompany/db/schema';
import { authenticated } from '../../orpc/base.ts';
import { Message, messageColumns } from '../messages/model.ts';
import { requireMember } from '../workspaces/access.ts';
import { openKinds } from '../channels/access.ts';
import { markNotificationsRead } from '../inbox/router.ts';

const Mention = z.object({ message: Message, readAt: z.date().nullable() });

export const mentions = {
  list: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/workspaces/{workspaceId}/mentions',
        summary: 'List messages that mention you',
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
    .output(z.array(Mention))
    .handler(async ({ input, context }) => {
      await requireMember(context.db, input.workspaceId, context.actor.id);
      return context.db
        .select({ message: messageColumns, readAt: table.readAt })
        .from(table)
        .innerJoin(messages, eq(messages.id, table.messageId))
        .innerJoin(channels, eq(channels.id, messages.channelId))
        .leftJoin(
          channelMembers,
          and(
            eq(channelMembers.channelId, channels.id),
            eq(channelMembers.userId, context.actor.id),
          ),
        )
        .where(
          and(
            eq(table.userId, context.actor.id),
            eq(channels.workspaceId, input.workspaceId),
            or(inArray(channels.kind, openKinds), isNotNull(channelMembers.userId)),
            input.status === 'unread' ? isNull(table.readAt) : undefined,
            input.before ? lt(table.messageId, input.before) : undefined,
          ),
        )
        .orderBy(desc(table.messageId))
        .limit(input.limit);
    }),

  markRead: authenticated
    .meta(openapi({ method: 'POST', path: '/mentions/read', summary: 'Mark mentions as read' }))
    .input(z.object({ messageIds: z.array(z.uuid()).min(1).max(100) }))
    .handler(async ({ input, context }) => {
      await context.events.write(context.actor.id, async (tx, emit) => {
        const read = await tx
          .update(table)
          .set({ readAt: new Date() })
          .where(
            and(
              eq(table.userId, context.actor.id),
              inArray(table.messageId, input.messageIds),
              isNull(table.readAt),
            ),
          )
          .returning({ messageId: table.messageId });
        if (read.length === 0) return;

        const located = await tx
          .select({ messageId: messages.id, workspaceId: channels.workspaceId })
          .from(messages)
          .innerJoin(channels, eq(channels.id, messages.channelId))
          .where(
            inArray(
              messages.id,
              read.map(({ messageId }) => messageId),
            ),
          );
        for (const [workspaceId, rows] of Map.groupBy(located, ({ workspaceId }) => workspaceId)) {
          const messageIds = rows.map(({ messageId }) => messageId);
          emit(
            workspaceId,
            { type: 'mention.read', data: { messageIds } },
            { recipientId: context.actor.id },
          );
          await markNotificationsRead(
            tx,
            emit,
            workspaceId,
            context.actor.id,
            inArray(notifications.messageId, messageIds),
          );
        }
      });
    }),
};
