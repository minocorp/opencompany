import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@opencompany/ui/components/button';
import { Field, FieldDescription, FieldLabel } from '@opencompany/ui/components/field';
import { orpc, toastError } from '@/shared/api';

export function BotDeliveries({ botId }: { botId: string }) {
  const queryClient = useQueryClient();
  const summary = orpc.bots.deliveries.summary.queryOptions({ input: { botId } });
  const { data } = useQuery({ ...summary, refetchOnMount: 'always' });
  const refresh = {
    onSuccess: () => queryClient.invalidateQueries({ queryKey: summary.queryKey }),
    onError: toastError,
  };
  const retry = useMutation(orpc.bots.deliveries.retry.mutationOptions(refresh));
  const discard = useMutation(orpc.bots.deliveries.discard.mutationOptions(refresh));
  if (!data) return null;
  return (
    <Field>
      <FieldLabel>Events</FieldLabel>
      <FieldDescription>
        {data.connections.length > 0
          ? `Connected ${data.connections.length === 1 ? 'once' : `${data.connections.length} times`}`
          : 'Not connected'}
        {' · '}
        {data.pending} waiting · {data.leased} in progress
      </FieldDescription>
      {data.failed.length > 0 && (
        <ul className="grid gap-1 text-sm">
          {data.failed.map((delivery) => (
            <li key={delivery.id} className="flex items-center gap-2">
              <span className="font-mono text-xs">{delivery.type}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                {delivery.failure ?? 'Failed'}
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => retry.mutate({ botId, deliveryId: delivery.id })}
              >
                Retry
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => discard.mutate({ botId, deliveryId: delivery.id })}
              >
                Drop
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Field>
  );
}
