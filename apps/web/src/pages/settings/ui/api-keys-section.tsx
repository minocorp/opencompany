import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { orpc, toastError } from '@/shared/api';
import { ConfirmButton } from './confirm-button.tsx';
import { KeyRows } from './key-rows.tsx';
import { NameDialog } from './name-dialog.tsx';
import { SettingsSection } from './section.tsx';
import { SecretDialog } from './secret-dialog.tsx';

export function ApiKeysSection() {
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const list = orpc.apiKeys.list.queryOptions();
  const { data: keys = [] } = useQuery({ ...list, refetchOnMount: 'always' });
  const refresh = () => queryClient.invalidateQueries({ queryKey: list.queryKey });
  const create = useMutation(orpc.apiKeys.create.mutationOptions({ onSuccess: refresh }));
  const revoke = useMutation(
    orpc.apiKeys.revoke.mutationOptions({
      onSuccess: refresh,
      onError: toastError,
    }),
  );

  return (
    <SettingsSection
      title="Personal keys"
      description="Act as yourself from scripts, the REST API or MCP clients."
      action={
        <Button size="sm" onClick={() => setCreating(true)}>
          Create key
        </Button>
      }
    >
      <KeyRows
        keys={keys}
        showLastUsed
        action={(key) => (
          <ConfirmButton
            label="Revoke"
            title={`Revoke ${key.name}?`}
            description="Anything using this key stops working immediately."
            confirm="Revoke"
            onConfirm={() => revoke.mutate({ id: key.id })}
          />
        )}
      />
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
            toastError(error);
          }
        }}
      />
      <SecretDialog
        secret={token}
        title="Your new API key"
        description="Copy it now. It will not be shown again."
        onClose={() => setToken(null)}
      />
    </SettingsSection>
  );
}
