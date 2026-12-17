import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Item, ItemContent, ItemDescription, ItemTitle } from '@opencompany/ui/components/item';
import { orpc, toastError } from '@/shared/api';
import { formatDate } from '@/shared/lib';
import { ConfirmButton } from './confirm-button.tsx';
import { RowActions, RowsState, SettingsSection } from './section.tsx';

/** Apps such as Claude or ChatGPT that act as you through MCP. */
export function ConnectedAppsSection() {
  const queryClient = useQueryClient();
  const list = orpc.connections.list.queryOptions();
  const apps = useQuery({ ...list, refetchOnMount: 'always' });
  const disconnect = useMutation(
    orpc.connections.revoke.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: list.queryKey }),
      onError: toastError,
    }),
  );

  return (
    <SettingsSection title="Connected apps" description="AI apps you let act as you through MCP.">
      <RowsState
        query={apps}
        count={apps.data?.length ?? 0}
        empty="No apps yet. Add this server’s /mcp address to Claude or ChatGPT to connect one."
      />
      {apps.data?.map((app) => (
        <Item key={app.id} render={<li />}>
          <ItemContent>
            <ItemTitle>{app.name}</ItemTitle>
            <ItemDescription>
              {app.verified ? app.host : `Unverified · ${app.host}`}
              {app.write ? '' : ' · read only'} · connected {formatDate(app.createdAt)}
              {app.lastUsedAt && ` · last used ${formatDate(app.lastUsedAt)}`}
            </ItemDescription>
          </ItemContent>
          <RowActions>
            <ConfirmButton
              label="Disconnect"
              title={`Disconnect ${app.name}?`}
              description="It loses access immediately and has to ask again to reconnect."
              confirm="Disconnect"
              onConfirm={() => disconnect.mutateAsync({ id: app.id })}
            />
          </RowActions>
        </Item>
      ))}
    </SettingsSection>
  );
}
