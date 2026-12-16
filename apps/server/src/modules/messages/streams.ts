import { eq } from 'drizzle-orm';
import { channels, messages } from '@opencompany/db/schema';
import type { Services } from '../../services.ts';
import { announceUpdate, notifyMessage } from './notify.ts';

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
      await announceUpdate(services.events, message.authorId, { id: messageId, ...message });
      await services.live.stream(message.workspaceId, messageId);
      notifyMessage(services, messageId);
    }
  };
}
