import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from '@opencompany/ui/components/item';
import { errorMessage, orpc } from '@/shared/api';
import { formatDate } from '@/shared/lib';
import { ConfirmButton } from './confirm-button.tsx';
import { NameDialog } from './name-dialog.tsx';
import { Section } from './section.tsx';
import { SecretDialog } from './secret-dialog.tsx';

export function ApiKeysSection() {
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const list = orpc.apiKeys.list.queryOptions();
  const { data: keys = [] } = useQuery(list);
  const refresh = () => queryClient.invalidateQueries({ queryKey: list.queryKey });
  const create = useMutation(orpc.apiKeys.create.mutationOptions({ onSuccess: refresh }));
  const revoke = useMutation(
    orpc.apiKeys.revoke.mutationOptions({
      onSuccess: refresh,
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );

  return (
    <Section
      title="Personal keys"
      description="Act as yourself from scripts, the REST API or MCP clients."
      action={
        <Button size="sm" onClick={() => setCreating(true)}>
          Create key
        </Button>
      }
    >
      {keys.length === 0 && <p className="p-4 text-sm text-muted-foreground">No keys yet.</p>}
      {keys.map((key) => (
        <Item key={key.id} size="sm">
          <ItemContent>
            <ItemTitle>{key.name}</ItemTitle>
            <ItemDescription>
              <span className="font-mono">{key.preview}</span> · created {formatDate(key.createdAt)}
              {key.lastUsedAt && ` · last used ${formatDate(key.lastUsedAt)}`}
            </ItemDescription>
          </ItemContent>
          <ItemActions>
            <ConfirmButton
              label="Revoke"
              title={`Revoke ${key.name}?`}
              description="Anything using this key stops working immediately."
              confirm="Revoke"
              onConfirm={() => revoke.mutate({ id: key.id })}
            />
          </ItemActions>
        </Item>
      ))}
      <NameDialog
        open={creating}
        onOpenChange={setCreating}
        title="Create an API key"
        description="Name it after where it will be used."
        submit="Create"
        onSubmit={async ({ name }) => {
          try {
            const created = await create.mutateAsync({ name });
            setCreating(false);
            setToken(created.token);
          } catch (error) {
            toast.error(errorMessage(error));
          }
        }}
      />
      <SecretDialog
        secret={token}
        title="Your new API key"
        description="Copy it now. It will not be shown again."
        onClose={() => setToken(null)}
      />
    </Section>
  );
}
