import { and, eq, isNull, lt, or, sql } from 'drizzle-orm';
import { channelMembers, channels, mentions, messages } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';

const unreadCap = 100;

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
          and (${messages.threadId} is null or ${messages.alsoInChannel})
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
        and ${mentions.userId} = ${viewerId}
        and ${mentions.readAt} is null
    )`.mapWith(Number),
  };
}
