import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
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
import { Section } from './section.tsx';

/** Apps such as Claude or ChatGPT that act as you through MCP. */
export function ConnectedAppsSection() {
  const queryClient = useQueryClient();
  const list = orpc.connections.list.queryOptions();
  const { data: apps = [] } = useQuery(list);
  const disconnect = useMutation(
    orpc.connections.revoke.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: list.queryKey }),
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );

  return (
    <Section title="Connected apps" description="AI apps you let act as you through MCP.">
      {apps.length === 0 && (
        <p className="p-4 text-sm text-muted-foreground">
          No apps yet. Add this server’s /mcp address to Claude or ChatGPT to connect one.
        </p>
      )}
      {apps.map((app) => (
        <Item key={app.id} size="sm">
          <ItemContent>
            <ItemTitle>{app.name}</ItemTitle>
            <ItemDescription>
              {app.verified ? app.host : `Unverified · ${app.host}`}
              {app.write ? '' : ' · read only'} · connected {formatDate(app.createdAt)}
              {app.lastUsedAt && ` · last used ${formatDate(app.lastUsedAt)}`}
            </ItemDescription>
          </ItemContent>
          <ItemActions>
            <ConfirmButton
              label="Disconnect"
              title={`Disconnect ${app.name}?`}
              description="It loses access immediately and has to ask again to reconnect."
              confirm="Disconnect"
              onConfirm={() => disconnect.mutate({ id: app.id })}
            />
          </ItemActions>
        </Item>
      ))}
    </Section>
  );
}
