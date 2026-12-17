import { useQuery } from '@tanstack/react-query';
import { callOutcome, type Call } from '@/entities/call';
import { channelsQuery } from '@/entities/channel';
import { useMembers, type Member } from '@/entities/member';

/** The people a direct call you started is still ringing. Empty once anyone picks up. */
export function useCallees(
  call: Call | undefined,
  workspaceId: string,
  viewerId: string,
): Member[] {
  const { data: channels = [] } = useQuery(channelsQuery(workspaceId));
  const members = useMembers(workspaceId);
  const channel = channels.find(({ id }) => id === call?.channelId);
  if (!call || channel?.kind !== 'direct') return [];
  const joinedIds = call.participants.map(({ userId }) => userId);
  const live = call.endedAt === null;
  if (callOutcome({ ...call, live, joinedIds, direct: true }, viewerId) !== 'calling') return [];
  return channel.participantIds.flatMap((userId) => {
    const member = members.byId.get(userId);
    return userId !== viewerId && member?.kind === 'human' ? [member] : [];
  });
}
