import { useQuery, useQueryClient } from '@tanstack/react-query';
import { WrenchIcon } from 'lucide-react';
import { useEffect } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@opencompany/ui/components/dropdown-menu';
import { callQuery } from '@/entities/call';
import { orpc } from '@/shared/api';
import { DropdownMenuActions } from '@/shared/ui';
import { useBotActions } from '../model/actions.ts';

export function BotToolsMenu({ workspaceId, callId }: { workspaceId: string; callId: string }) {
  const queryClient = useQueryClient();
  const { data: call } = useQuery(callQuery(callId));
  const seated = call?.bots.map(({ botId }) => botId).join(',') ?? '';
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: orpc.tools.list.key() });
  }, [queryClient, seated]);
  const actions = useBotActions(workspaceId, 'voice', { callId });
  if (actions.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button size="icon-sm" variant="ghost" aria-label="Bot tools" title="Bot tools" />}
      >
        <WrenchIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuActions actions={actions} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
