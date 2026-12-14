import { useMutation, useQuery } from '@tanstack/react-query';
import { HeadphonesIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { activeCallsQuery, callsAvailableQuery } from '@/entities/call';
import { errorMessage, orpc } from '@/shared/api';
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
  const start = useMutation(
    orpc.calls.start.mutationOptions({
      onSuccess: (call) => void session.join(call.id),
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );
  if (!availability?.available) return null;

  const live = active.find((call) => call.channelId === channelId);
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
            disabled={start.isPending || session.connecting}
            className={live ? 'text-emerald-600 dark:text-emerald-400' : undefined}
            onClick={() => {
              if (inside) session.setExpanded(true);
              else if (live) void session.join(live.id);
              else start.mutate({ channelId });
            }}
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
