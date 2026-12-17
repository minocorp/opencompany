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
  const count = live?.participants.filter(({ present }) => present).length ?? 0;
  const action = callAction(
    live !== undefined,
    live !== undefined && session.callId === live.id,
    count,
  );

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            size={action.text ? 'sm' : 'icon-sm'}
            variant={action.variant}
            aria-label={action.label}
            loading={session.connecting}
            onClick={() => void (live ? session.join(live.id) : session.start(channelId))}
          />
        }
      >
        <HeadphonesIcon />
        {action.text}
      </TooltipTrigger>
      <TooltipContent>{action.label}</TooltipContent>
    </Tooltip>
  );
}

/** What the button offers: start a call, join the one running here, or open the one you're in. */
function callAction(live: boolean, inside: boolean, count: number) {
  if (inside) return { label: 'Open call', text: 'In call', variant: 'secondary' } as const;
  if (live)
    return {
      label: 'Join call',
      text: count > 0 ? `Join · ${count}` : 'Join',
      variant: 'success',
    } as const;
  return { label: 'Start a call', text: null, variant: 'ghost' } as const;
}
