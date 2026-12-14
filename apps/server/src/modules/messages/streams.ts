import { eq } from 'drizzle-orm';
import { channels, messages } from '@opencompany/db/schema';
import type { Services } from '../../services.ts';

export function createStreamCloser(services: Services) {
  return async function closeInterrupted(messageIds: string[]) {
    for (const messageId of messageIds) {
      const [message] = await services.db
        .select({
          channelId: messages.channelId,
          authorId: messages.authorId,
          workspaceId: channels.workspaceId,
        })
        .from(messages)
        .innerJoin(channels, eq(channels.id, messages.channelId))
        .where(eq(messages.id, messageId));
      if (!message) continue;
      await services.events.write(message.authorId, async (_tx, emit) =>
        emit(
          message.workspaceId,
          { type: 'message.updated', data: { messageId } },
          { channelId: message.channelId },
        ),
      );
      await services.live.stream(message.workspaceId, messageId);
      void services.push.notifyMessage(messageId);
      void services.announce.message(messageId);
      void services.inbox.message(messageId);
    }
  };
}
