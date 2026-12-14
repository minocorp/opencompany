import type { EventHandler } from '@/shared/api';
import { ephemeralsQuery } from '../api/ephemerals.ts';
import { refreshMessage, storeMessage } from './cache.ts';

export const handleMessageEvent: EventHandler = (event, { queryClient }) => {
  if (event.type === 'ephemeral.created' || event.type === 'ephemeral.deleted') {
    void queryClient.invalidateQueries({
      queryKey: ephemeralsQuery(event.data.channelId).queryKey,
    });
    return;
  }
  if (
    event.type !== 'message.created' &&
    event.type !== 'message.updated' &&
    event.type !== 'message.deleted' &&
    event.type !== 'reaction.added' &&
    event.type !== 'reaction.removed'
  )
    return;
  const { message } = event.data;
  storeMessage(queryClient, message);
  if (message.threadId && (event.type === 'message.created' || event.type === 'message.deleted')) {
    void refreshMessage(queryClient, message.threadId);
  }
};
