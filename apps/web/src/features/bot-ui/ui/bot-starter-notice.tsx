import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import { errorMessage, orpc } from '@/shared/api';

export function BotStarterNotice({ workspaceId, botId }: { workspaceId: string; botId: string }) {
  const queryClient = useQueryClient();
  const { data: bots = [] } = useQuery(orpc.bots.list.queryOptions({ input: { workspaceId } }));
  const bot = bots.find(({ id }) => id === botId);
  const options = {
    onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.bots.list.key() }),
    onError: (error: Error) => toast.error(errorMessage(error)),
  };
  const block = useMutation(orpc.bots.block.mutationOptions(options));
  const unblock = useMutation(orpc.bots.unblock.mutationOptions(options));
  if (!bot) return null;
  const busy = block.isPending || unblock.isPending;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
      <p className="min-w-0 flex-1 text-muted-foreground">
        {bot.blocked
          ? `You turned off direct messages from ${bot.name}.`
          : `${bot.name} started this conversation.`}
      </p>
      <Button
        size="sm"
        variant={bot.blocked ? 'outline' : 'ghost'}
        disabled={busy}
        onClick={() => (bot.blocked ? unblock : block).mutate({ botId })}
      >
        {bot.blocked ? 'Allow messages' : `Block ${bot.name}`}
      </Button>
    </div>
  );
}
