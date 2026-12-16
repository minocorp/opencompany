import type { EventHandler } from '@/shared/api';
import { ephemeralsQuery } from '../api/ephemerals.ts';
import { refreshThread, storeMessage } from './cache.ts';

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
  if (event.type === 'message.created' || event.type === 'message.deleted')
    void refreshThread(queryClient, message);
};
