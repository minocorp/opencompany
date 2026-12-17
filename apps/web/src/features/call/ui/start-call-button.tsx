import { useQuery } from '@tanstack/react-query';
import { HeadphonesIcon } from 'lucide-react';
import { Button } from '@opencompany/ui/components/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { activeCallsQuery, callsAvailableQuery } from '@/entities/call';
import { useCallSession } from '../model/call-session.tsx';

export function StartCallButton({
  workspaceId,
  channelId,
}: {
  workspaceId: string;
  channelId: string;
}) {
  const session = useCallSession();
  const { data: availability } = useQuery(callsAvailableQuery());
  const { data: active = [] } = useQuery({
    ...activeCallsQuery(workspaceId),
    enabled: availability?.available === true,
  });
  if (!availability?.available) return null;

  // A call everyone has left is over, even in the seconds before the server closes it.
  const live = active.find(
    (call) => call.channelId === channelId && call.participants.some(({ present }) => present),
  );
  const inside = live !== undefined && session.callId === live.id;
  const count = live?.participants.filter(({ present }) => present).length ?? 0;
  const label = inside ? 'Open call' : live ? 'Join call' : 'Start a call';

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            size={live ? 'sm' : 'icon-sm'}
            variant={live ? 'secondary' : 'ghost'}
            aria-label={label}
            disabled={session.connecting}
            className={live ? 'text-success' : undefined}
            onClick={() => void (live ? session.join(live.id) : session.start(channelId))}
          />
        }
      >
        <HeadphonesIcon />
        {live && (inside ? 'In call' : count > 0 ? `Join · ${count}` : 'Join')}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
