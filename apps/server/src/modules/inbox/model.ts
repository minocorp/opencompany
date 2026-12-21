import { and, count, eq, inArray, isNull, or, type SQLWrapper } from 'drizzle-orm';
import { channels, members, mentions, messages, notifications } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { Emit } from '../../events/log.ts';
import { visibleTo } from '../channels/access.ts';

export const unreadFor = (userId: string | SQLWrapper) =>
  and(
    isNull(notifications.readAt),
    or(isNull(notifications.messageId), and(isNull(messages.deletedAt), visibleTo(userId))),
  );

export async function unreadCounts(db: Database, userIds: string[]) {
  if (userIds.length === 0) return new Map<string, number>();
  const rows = await db
    .select({ userId: notifications.userId, count: count() })
    .from(notifications)
    .innerJoin(
      members,
      and(
        eq(members.workspaceId, notifications.workspaceId),
        eq(members.userId, notifications.userId),
      ),
    )
    .leftJoin(messages, eq(messages.id, notifications.messageId))
    .leftJoin(channels, eq(channels.id, messages.channelId))
    .where(and(inArray(notifications.userId, userIds), unreadFor(notifications.userId)))
    .groupBy(notifications.userId);
  return new Map(rows.map(({ userId, count }) => [userId, count]));
}

export async function markNotificationsRead(
  tx: Database,
  emit: Emit,
  workspaceId: string,
  userId: string,
  scope: ReturnType<typeof and>,
) {
  const read = await tx
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.userId, userId),
        eq(notifications.workspaceId, workspaceId),
        isNull(notifications.readAt),
        scope,
      ),
    )
    .returning({ id: notifications.id, messageId: notifications.messageId });
  if (read.length === 0) return;
  emit(
    workspaceId,
    { type: 'notification.read', data: { notificationIds: read.map(({ id }) => id) } },
    { recipientId: userId },
  );
  const messageIds = read.flatMap(({ messageId }) => (messageId ? [messageId] : []));
  if (messageIds.length === 0) return;
  const mentionsRead = await tx
    .update(mentions)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(mentions.userId, userId),
        inArray(mentions.messageId, messageIds),
        isNull(mentions.readAt),
      ),
    )
    .returning({ messageId: mentions.messageId });
  if (mentionsRead.length > 0)
    emit(
      workspaceId,
      {
        type: 'mention.read',
        data: { messageIds: mentionsRead.map(({ messageId }) => messageId) },
      },
      { recipientId: userId },
    );
}
