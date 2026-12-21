import { AvatarGroup, AvatarGroupCount } from '@opencompany/ui/components/avatar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { UserAvatar } from '@/entities/member';
import type { Peer } from '@/shared/collaboration';

const visible = 4;

/** Who else is on the page. Focusing the group, by keyboard or touch, names them. */
export function Presence({ peers }: { peers: Peer[] }) {
  if (peers.length === 0) return null;
  const names = peers.map(({ name }) => name).join(', ');
  return (
    <Tooltip>
      <TooltipTrigger
        render={<AvatarGroup role="group" tabIndex={0} aria-label={`Also here: ${names}`} />}
      >
        {peers.slice(0, visible).map((peer) => (
          <UserAvatar key={peer.clientId} name={peer.name} seed={peer.id} kind="human" size="sm" />
        ))}
        {peers.length > visible && (
          <AvatarGroupCount className="size-6">+{peers.length - visible}</AvatarGroupCount>
        )}
      </TooltipTrigger>
      <TooltipContent>{names}</TooltipContent>
    </Tooltip>
  );
}
