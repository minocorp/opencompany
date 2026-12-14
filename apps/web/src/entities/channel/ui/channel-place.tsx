import { useQuery } from '@tanstack/react-query';
import { channelQuery, channelsQuery } from '../api/channels.ts';
import { channelPlace } from '../lib/label.ts';

export function ChannelPlace({
  channelId,
  workspaceId,
  viewerId,
  nameOf,
}: {
  channelId: string;
  workspaceId: string;
  viewerId: string;
  nameOf: (userId: string) => string;
}) {
  const { data: channels = [] } = useQuery(channelsQuery(workspaceId));
  const listed = channels.find(({ id }) => id === channelId);
  const { data: fetched } = useQuery({ ...channelQuery(channelId), enabled: !listed });
  const channel = listed ?? fetched;
  return channel ? channelPlace(channel, viewerId, nameOf) : 'Channel';
}
