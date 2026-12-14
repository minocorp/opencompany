import { orpc, type EventHandler } from '@/shared/api';
import { stopTyping } from './typing.ts';

const affectsChannels = new Set([
  'channel.created',
  'channel.archived',
  'channel.updated',
  'channel.member_joined',
  'channel.member_left',
  'channel.read',
  'message.created',
  'message.deleted',
  'mention.read',
]);

export const handleChannelEvent: EventHandler = (event, { queryClient, workspaceId }) => {
  if (event.type === 'message.created' && event.data.message.authorId) {
    const { channelId, threadId, authorId } = event.data.message;
    stopTyping(channelId, threadId, authorId);
  }
  if (!affectsChannels.has(event.type)) return;
  void queryClient.invalidateQueries({
    queryKey: orpc.channels.list.key({ input: { workspaceId } }),
  });
  void queryClient.invalidateQueries({ queryKey: orpc.channels.get.key() });
  if (event.type === 'channel.member_joined' || event.type === 'channel.member_left') {
    void queryClient.invalidateQueries({ queryKey: orpc.channels.members.key() });
  }
};
