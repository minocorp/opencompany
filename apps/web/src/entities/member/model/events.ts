import { orpc, type EventHandler } from '@/shared/api';

const affectsTools = new Set([
  'channel.member_joined',
  'channel.member_left',
  'call.updated',
  'member.role_changed',
]);

export const handleMemberEvent: EventHandler = (event, { queryClient, workspaceId, viewerId }) => {
  const botChanged = event.type.startsWith('bot.');
  if (event.type.startsWith('member.') || botChanged) {
    void queryClient.invalidateQueries({
      queryKey: orpc.members.list.key({ input: { workspaceId } }),
    });
  }
  if (event.type === 'member.updated' && event.data.userId === viewerId) {
    void queryClient.invalidateQueries({ queryKey: orpc.users.me.key() });
  }
  if (botChanged) {
    for (const queryKey of [
      orpc.bots.list.key({ input: { workspaceId } }),
      orpc.bots.get.key(),
      orpc.bots.resource.key(),
    ])
      void queryClient.invalidateQueries({ queryKey });
  }
  if (botChanged || affectsTools.has(event.type))
    void queryClient.invalidateQueries({ queryKey: orpc.tools.key() });
};
