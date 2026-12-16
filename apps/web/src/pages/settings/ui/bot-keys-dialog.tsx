import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@opencompany/ui/components/dialog';
import { orpc, toastError, type Outputs } from '@/shared/api';
import { CopyField } from '@/shared/ui';
import { ConfirmButton } from './confirm-button.tsx';
import { KeyRows } from './key-rows.tsx';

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
  const create = useMutation(
    orpc.bots.keys.create.mutationOptions({
      onError: toastError,
      onSuccess: async (created) => {
        setToken(created.token);
        await refresh();
      },
    }),
  );
  const revoke = useMutation(
    orpc.bots.keys.revoke.mutationOptions({ onSuccess: refresh, onError: toastError }),
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle>{bot.name} keys</DialogTitle>
        <DialogDescription>
          The bot uses a key to call the API, stay connected with opencompany.js, or connect over
          MCP at {location.origin}/mcp.
        </DialogDescription>
      </DialogHeader>
      {token && (
        <div className="grid gap-2">
          <p className="text-sm">Copy the new key now. It will not be shown again.</p>
          <CopyField value={token} label="New key" />
        </div>
      )}
      <div className="-mx-4 grid">
        <KeyRows
          keys={keys}
          action={(key) => (
            <ConfirmButton
              label="Revoke"
              title={`Revoke ${key.name}?`}
              description="Anything using this key stops working immediately."
              confirm="Revoke"
              onConfirm={() => revoke.mutate({ botId: bot.id, keyId: key.id })}
            />
          )}
        />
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
