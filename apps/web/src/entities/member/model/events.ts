import { orpc, type EventHandler } from '@/shared/api';

export const handleMemberEvent: EventHandler = (event, { queryClient, workspaceId }) => {
  if (event.type.startsWith('member.') || event.type.startsWith('bot.')) {
    void queryClient.invalidateQueries({
      queryKey: orpc.members.list.key({ input: { workspaceId } }),
    });
  }
  if (event.type.startsWith('bot.')) {
    void queryClient.invalidateQueries({
      queryKey: orpc.bots.list.key({ input: { workspaceId } }),
    });
  }
};
