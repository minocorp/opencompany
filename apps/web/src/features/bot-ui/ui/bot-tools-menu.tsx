import { useQuery, useQueryClient } from '@tanstack/react-query';
import { WrenchIcon } from 'lucide-react';
import { useEffect } from 'react';
import { callQuery } from '@/entities/call';
import { orpc } from '@/shared/api';
import { ActionsMenu } from '@/shared/ui';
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
  return <ActionsMenu label="Bot tools" icon={WrenchIcon} tooltip actions={actions} />;
}
