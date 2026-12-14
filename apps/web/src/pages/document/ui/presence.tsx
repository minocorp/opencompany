import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { initials } from '@/shared/lib';
import type { Peer } from '../model/session.ts';

const visible = 4;

export function Presence({ peers }: { peers: Peer[] }) {
  if (peers.length === 0) return null;
  const names = peers.map(({ name }) => name).join(', ');
  return (
    <Tooltip>
      <TooltipTrigger
        render={<div className="flex -space-x-1.5" aria-label={`Also here: ${names}`} />}
      >
        {peers.slice(0, visible).map((peer) => (
          <span
            key={peer.clientId}
            className="flex size-6 items-center justify-center rounded-full text-[0.625rem] font-medium text-white ring-2 ring-background"
            style={{ backgroundColor: peer.color }}
          >
            {initials(peer.name)}
          </span>
        ))}
        {peers.length > visible && (
          <span className="flex size-6 items-center justify-center rounded-full bg-muted text-[0.625rem] ring-2 ring-background">
            +{peers.length - visible}
          </span>
        )}
      </TooltipTrigger>
      <TooltipContent>{names}</TooltipContent>
    </Tooltip>
  );
}
