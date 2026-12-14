import { useQuery } from '@tanstack/react-query';
import type { Call } from '@/entities/call';
import { channelPlace, channelsQuery } from '@/entities/channel';
import { useMembers } from '@/entities/member';

export function useCallTitle(
  call: Pick<Call, 'title' | 'channelId'> | undefined,
  workspaceId: string,
  viewerId: string,
) {
  const { data: channels = [] } = useQuery(channelsQuery(workspaceId));
  const members = useMembers(workspaceId);
  if (!call) return 'Call';
  if (call.title) return call.title;
  const channel = channels.find(({ id }) => id === call.channelId);
  if (!channel) return 'Call';
  return channelPlace(channel, viewerId, (userId) => members.byId.get(userId)?.name ?? 'Someone');
}
