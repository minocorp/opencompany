import { orpc, type EventHandler } from '@/shared/api';

export const handleMentionEvent: EventHandler = (event, { queryClient, viewerId }) => {
  const relevant =
    event.type === 'mention.read' ||
    event.type === 'channel.read' ||
    event.type === 'message.updated' ||
    event.type === 'message.deleted' ||
    (event.type === 'message.created' && event.data.message.mentions.includes(viewerId));
  if (relevant) void queryClient.invalidateQueries({ queryKey: orpc.mentions.list.key() });
};
