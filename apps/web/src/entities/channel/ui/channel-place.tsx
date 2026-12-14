import { useQuery } from '@tanstack/react-query';
import { channelQuery, channelsQuery, type Channel } from '../api/channels.ts';
import { channelPlace } from '../lib/label.ts';

export function ChannelPlace({
  channelId,
  workspaceId,
  viewerId,
  nameOf,
  attachedPlace,
}: {
  channelId: string;
  workspaceId: string;
  viewerId: string;
  nameOf: (userId: string) => string;
  attachedPlace?: (channel: Channel) => string | undefined;
}) {
  const { data: channels = [] } = useQuery(channelsQuery(workspaceId));
  const listed = channels.find(({ id }) => id === channelId);
  const { data: fetched } = useQuery({ ...channelQuery(channelId), enabled: !listed });
  const channel = listed ?? fetched;
  if (!channel) return 'Channel';
  return attachedPlace?.(channel) ?? channelPlace(channel, viewerId, nameOf);
}
