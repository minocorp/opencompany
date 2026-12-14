import { HashIcon, LockIcon, UserIcon, UsersIcon } from 'lucide-react';
import type { Channel } from '../api/channels.ts';

export function ChannelIcon({
  channel,
  className,
}: {
  channel: Pick<Channel, 'kind' | 'participantIds'>;
  className?: string;
}) {
  if (channel.kind === 'public') return <HashIcon className={className} />;
  if (channel.kind === 'private') return <LockIcon className={className} />;
  return channel.participantIds.length > 2 ? (
    <UsersIcon className={className} />
  ) : (
    <UserIcon className={className} />
  );
}
