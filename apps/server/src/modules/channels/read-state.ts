import { and, desc, eq, gte, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import {
  channelMembers,
  channels,
  mentions,
  messages,
  notifications,
} from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { authenticated } from '../../orpc/base.ts';
import { markNotificationsRead } from '../inbox/model.ts';
import { inChannel } from '../messages/model.ts';
import { membershipOf, requireChannel, requireMembership } from './access.ts';

const unreadCap = 100;

const ChannelId = z.object({ channelId: z.uuid() });

export async function advanceRead(
  db: Database,
  channelId: string,
  userId: string,
  messageId: string,
) {
  const advanced = await db
    .update(channelMembers)
    .set({ lastReadMessageId: messageId })
    .where(
      and(
        eq(channelMembers.channelId, channelId),
        eq(channelMembers.userId, userId),
        or(
          isNull(channelMembers.lastReadMessageId),
          lt(channelMembers.lastReadMessageId, messageId),
        ),
      ),
    )
    .returning({ channelId: channelMembers.channelId });
  return advanced.length > 0;
}

export function readStateColumns(viewerId: string) {
  return {
    lastReadMessageId: channelMembers.lastReadMessageId,
    unreadCount: sql<number>`case when ${channelMembers.userId} is null then 0 else (
      select count(*) from (
        select 1 from ${messages}
        where ${messages.channelId} = ${channels.id}
          and ${inChannel}
          and ${messages.deletedAt} is null
          and ${messages.authorId} is distinct from ${viewerId}
          and (${channelMembers.lastReadMessageId} is null or ${messages.id} > ${channelMembers.lastReadMessageId})
        limit ${unreadCap}
      ) as unread
    ) end`.mapWith(Number),
    mentionCount: sql<number>`(
      select count(*) from ${mentions}
      inner join ${messages} on ${messages.id} = ${mentions.messageId}
      where ${messages.channelId} = ${channels.id}
        and ${inChannel}
        and ${mentions.userId} = ${viewerId}
        and ${mentions.readAt} is null
    )`.mapWith(Number),
  };
}

export const markRead = authenticated
  .meta(
    openapi({
      method: 'POST',
      path: '/channels/{channelId}/read',
      summary: 'Mark a channel as read',
      description: 'Reads up to the given message, or everything when no message is given.',
    }),
  )
  .input(ChannelId.extend({ messageId: z.uuid().optional() }))
  .handler(async ({ input, context }) => {
    const channel = await requireChannel(context.db, input.channelId, context.actor.id);
    requireMembership(channel);
    const [message] = await context.db
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.channelId, channel.id),
          input.messageId ? eq(messages.id, input.messageId) : inChannel,
        ),
      )
      .orderBy(desc(messages.id))
      .limit(1);
    if (!message) {
      if (input.messageId) throw new ORPCError('NOT_FOUND', { message: 'Message not found' });
      return;
    }

    await context.events.write(context.actor.id, async (tx, emit) => {
      if (!(await advanceRead(tx, channel.id, context.actor.id, message.id))) return;
      await markNotificationsRead(
        tx,
        emit,
        channel.workspaceId,
        context.actor.id,
        inArray(
          notifications.messageId,
          tx
            .select({ id: messages.id })
            .from(messages)
            .where(
              and(eq(messages.channelId, channel.id), inChannel, lte(messages.id, message.id)),
            ),
        ),
      );
      await tx
        .update(mentions)
        .set({ readAt: new Date() })
        .where(
          and(
            eq(mentions.userId, context.actor.id),
            isNull(mentions.readAt),
            lte(mentions.messageId, message.id),
            inArray(
              mentions.messageId,
              tx
                .select({ id: messages.id })
                .from(messages)
                .where(and(eq(messages.channelId, channel.id), inChannel)),
            ),
          ),
        );
      emit(
        channel.workspaceId,
        { type: 'channel.read', data: { channelId: channel.id, messageId: message.id } },
        { channelId: channel.id, recipientId: context.actor.id },
      );
    });
  });

export const markUnread = authenticated
  .meta(
    openapi({
      method: 'POST',
      path: '/channels/{channelId}/unread',
      summary: 'Mark a channel as unread from a message',
      description: 'The given message and everything after it count as unread again.',
    }),
  )
  .input(ChannelId.extend({ messageId: z.uuid() }))
  .handler(async ({ input, context }) => {
    const channel = await requireChannel(context.db, input.channelId, context.actor.id);
    requireMembership(channel);
    const topLevel = and(eq(messages.channelId, channel.id), inChannel);
    const [target] = await context.db
      .select({ id: messages.id })
      .from(messages)
      .where(and(topLevel, eq(messages.id, input.messageId)));
    if (!target) throw new ORPCError('NOT_FOUND', { message: 'Message not found' });
    const [previous] = await context.db
      .select({ id: messages.id })
      .from(messages)
      .where(and(topLevel, lt(messages.id, target.id)))
      .orderBy(desc(messages.id))
      .limit(1);

    await context.events.write(context.actor.id, async (tx, emit) => {
      await tx
        .update(channelMembers)
        .set({ lastReadMessageId: previous?.id ?? null })
        .where(membershipOf(channel.id, context.actor.id));
      await tx
        .update(mentions)
        .set({ readAt: null })
        .where(
          and(
            eq(mentions.userId, context.actor.id),
            gte(mentions.messageId, target.id),
            inArray(
              mentions.messageId,
              tx.select({ id: messages.id }).from(messages).where(topLevel),
            ),
          ),
        );
      emit(
        channel.workspaceId,
        { type: 'channel.unread', data: { channelId: channel.id, messageId: target.id } },
        { channelId: channel.id, recipientId: context.actor.id },
      );
    });
  });
