import type { Channel } from '../api/channels.ts';

export function channelLabel(
  channel: Pick<Channel, 'kind' | 'name' | 'participantIds'>,
  viewerId: string,
  nameOf: (userId: string) => string,
) {
  if (channel.name) return channel.name;
  const others = channel.participantIds.filter((id) => id !== viewerId);
  return (others.length > 0 ? others : [viewerId]).map(nameOf).join(', ');
}

export function channelPlace(
  channel: Pick<Channel, 'kind' | 'name' | 'participantIds'>,
  viewerId: string,
  nameOf: (userId: string) => string,
) {
  const label = channelLabel(channel, viewerId, nameOf);
  if (channel.kind === 'document') return 'Page comments';
  return channel.kind === 'direct' || channel.kind === 'issue' ? label : `#${label}`;
}
