import { and, eq, inArray, isNull } from 'drizzle-orm';
import { mentions, notifications } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { Emit } from '../../events/log.ts';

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
