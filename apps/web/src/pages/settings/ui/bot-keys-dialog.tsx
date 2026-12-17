import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@opencompany/ui/components/dialog';
import { orpc, toastError, type Outputs } from '@/shared/api';
import { ConfirmButton } from './confirm-button.tsx';
import { KeyRows } from './key-rows.tsx';
import { NameDialog } from './name-dialog.tsx';
import { RowList } from './section.tsx';
import { SecretDialog } from './secret-dialog.tsx';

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
  const [creating, setCreating] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const list = orpc.bots.keys.list.queryOptions({ input: { botId: bot.id } });
  const keys = useQuery(list);
  const refresh = () => queryClient.invalidateQueries({ queryKey: list.queryKey });
  const create = useMutation(
    orpc.bots.keys.create.mutationOptions({ onSuccess: refresh, onError: toastError }),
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
      <RowList>
        <KeyRows
          query={keys}
          action={(key) => (
            <ConfirmButton
              label="Revoke"
              title={`Revoke ${key.name}?`}
              description="Anything using this key stops working immediately."
              confirm="Revoke"
              onConfirm={() => revoke.mutateAsync({ botId: bot.id, keyId: key.id })}
            />
          )}
        />
      </RowList>
      <DialogFooter>
        <Button onClick={() => setCreating(true)}>Create key</Button>
      </DialogFooter>
      <NameDialog
        open={creating}
        onOpenChange={setCreating}
        title="Create a key"
        description="Name it after where it will be used."
        submit="Create"
        onSubmit={async ({ name }) =>
          setToken((await create.mutateAsync({ botId: bot.id, name })).token)
        }
      />
      <SecretDialog
        secret={token}
        title="Your new key"
        description="Copy it now. It will not be shown again."
        onClose={() => setToken(null)}
      />
    </>
  );
}
