import { useQuery } from '@tanstack/react-query';
import { BotIcon } from 'lucide-react';
import { toast } from 'sonner';
import { client, errorMessage, orpc } from '@/shared/api';
import type { MenuAction } from '@/shared/ui';
import { openFormFrom, replyOf } from './forms.ts';

type Surface = 'message_action' | 'issue_action' | 'voice';

type Context = { messageId: string } | { issueId: string } | { callId: string };

export function useBotActions(
  workspaceId: string,
  surface: Surface,
  context: Context,
  channelId?: string,
): MenuAction[] {
  const { data: tools = [] } = useQuery(
    orpc.tools.list.queryOptions({
      input: {
        workspaceId,
        surface,
        ...(channelId && { channelId }),
        ...('callId' in context && { callId: context.callId }),
      },
      staleTime: 60_000,
    }),
  );
  return tools.map((tool) => ({
    label: `${tool.title ?? tool.name} · ${tool.botName}`,
    icon: BotIcon,
    onSelect: () => {
      const toastId = toast.loading(`Asking ${tool.botName}…`);
      client.tools
        .invoke({ botId: tool.botId, tool: tool.name, surface, arguments: {}, context })
        .then((outcome) => {
          if (outcome.status === 'offline')
            return void toast.error(`${tool.botName} is offline`, { id: toastId });
          if (outcome.status === 'expired')
            return void toast.error(`${tool.botName} didn’t respond`, { id: toastId });
          if (openFormFrom(tool.botId, outcome)) return void toast.dismiss(toastId);
          const reply = replyOf(outcome);
          if (!reply) return void toast.dismiss(toastId);
          if (reply.failed) return void toast.error(reply.text, { id: toastId });
          toast(reply.text, { id: toastId, description: tool.botName });
        })
        .catch((error: unknown) => toast.error(errorMessage(error), { id: toastId }));
    },
  }));
}
