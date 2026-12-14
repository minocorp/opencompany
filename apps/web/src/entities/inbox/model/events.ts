import { orpc, type EventHandler } from '@/shared/api';

const affectsInbox = new Set([
  'notification.created',
  'notification.read',
  'message.updated',
  'message.deleted',
  'issue.updated',
  'issue.deleted',
  'document.updated',
  'document.deleted',
]);

export const handleInboxEvent: EventHandler = (event, { queryClient }) => {
  if (!affectsInbox.has(event.type)) return;
  void queryClient.invalidateQueries({ queryKey: orpc.inbox.key() });
};
