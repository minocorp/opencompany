import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@opencompany/ui/components/dialog';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from '@opencompany/ui/components/item';
import { errorMessage, orpc, type Outputs } from '@/shared/api';
import { formatDate } from '@/shared/lib';
import { CopyField } from '@/shared/ui';

type Bot = Outputs['bots']['create'];

export function BotKeysDialog({ bot, onClose }: { bot: Bot | null; onClose: () => void }) {
  return (
    <Dialog open={bot !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">{bot && <BotKeys bot={bot} />}</DialogContent>
    </Dialog>
  );
}

function BotKeys({ bot }: { bot: Bot }) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(null);
  const list = orpc.bots.keys.list.queryOptions({ input: { botId: bot.id } });
  const { data: keys = [] } = useQuery(list);
  const refresh = () => queryClient.invalidateQueries({ queryKey: list.queryKey });
  const onError = (error: unknown) => toast.error(errorMessage(error));
  const create = useMutation(
    orpc.bots.keys.create.mutationOptions({
      onError,
      onSuccess: async (created) => {
        setToken(created.token);
        await refresh();
      },
    }),
  );
  const revoke = useMutation(
    orpc.bots.keys.revoke.mutationOptions({ onSuccess: refresh, onError }),
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle>{bot.name} keys</DialogTitle>
        <DialogDescription>
          The bot uses a key to call the API, stay connected with @opencompany/sdk, or connect over
          MCP at {location.origin}/mcp.
        </DialogDescription>
      </DialogHeader>
      {token && (
        <div className="grid gap-2">
          <p className="text-sm">Copy the new key now. It will not be shown again.</p>
          <CopyField value={token} label="New key" />
        </div>
      )}
      <div className="divide-y rounded-lg border">
        {keys.length === 0 && <p className="p-4 text-sm text-muted-foreground">No keys yet.</p>}
        {keys.map((key) => (
          <Item key={key.id} size="sm">
            <ItemContent>
              <ItemTitle>{key.name}</ItemTitle>
              <ItemDescription>
                <span className="font-mono">{key.preview}</span> · created{' '}
                {formatDate(key.createdAt)}
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => revoke.mutate({ botId: bot.id, keyId: key.id })}
              >
                Revoke
              </Button>
            </ItemActions>
          </Item>
        ))}
      </div>
      <Button
        disabled={create.isPending}
        onClick={() => create.mutate({ botId: bot.id, name: `key ${keys.length + 1}` })}
      >
        Create key
      </Button>
    </>
  );
}
