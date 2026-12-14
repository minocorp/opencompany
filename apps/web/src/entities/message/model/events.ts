import type { EventHandler } from '@/shared/api';
import { refreshMessage, storeMessage } from './cache.ts';

export const handleMessageEvent: EventHandler = (event, { queryClient }) => {
  if (
    event.type !== 'message.created' &&
    event.type !== 'message.updated' &&
    event.type !== 'message.deleted'
  )
    return;
  const { message } = event.data;
  storeMessage(queryClient, message);
  if (message.threadId && event.type !== 'message.updated') {
    void refreshMessage(queryClient, message.threadId);
  }
};
