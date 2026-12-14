import { orpc, type EventHandler } from '@/shared/api';

export const handleMemberEvent: EventHandler = (event, { queryClient, workspaceId, viewerId }) => {
  if (event.type.startsWith('member.') || event.type.startsWith('bot.')) {
    void queryClient.invalidateQueries({
      queryKey: orpc.members.list.key({ input: { workspaceId } }),
    });
  }
  if (event.type === 'member.updated' && event.data.userId === viewerId) {
    void queryClient.invalidateQueries({ queryKey: orpc.users.me.key() });
  }
  if (event.type.startsWith('bot.')) {
    void queryClient.invalidateQueries({
      queryKey: orpc.bots.list.key({ input: { workspaceId } }),
    });
  }
};
