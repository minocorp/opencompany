import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@opencompany/ui/components/button';
import { FieldDescription, FieldLegend, FieldSet } from '@opencompany/ui/components/field';
import { orpc, toastError } from '@/shared/api';
import { Loading, LoadError } from '@/shared/ui';
import { ConfirmButton } from './confirm-button.tsx';

export function BotDeliveries({ botId }: { botId: string }) {
  const queryClient = useQueryClient();
  const summary = orpc.bots.deliveries.summary.queryOptions({ input: { botId } });
  const query = useQuery({ ...summary, refetchOnMount: 'always' });
  const refresh = {
    onSuccess: () => queryClient.invalidateQueries({ queryKey: summary.queryKey }),
    onError: toastError,
  };
  const retry = useMutation(orpc.bots.deliveries.retry.mutationOptions(refresh));
  const discard = useMutation(orpc.bots.deliveries.discard.mutationOptions(refresh));
  const data = query.data;
  return (
    <FieldSet className="gap-1.5">
      <FieldLegend variant="label" className="mb-0">
        Events
      </FieldLegend>
      {!data ? (
        query.isLoadingError ? (
          <LoadError className="p-2" onRetry={() => void query.refetch()} />
        ) : (
          <Loading className="h-10" />
        )
      ) : (
        <>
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
                  <div className="-mr-2.5 flex shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`Retry ${delivery.type}`}
                      onClick={() => retry.mutate({ botId, deliveryId: delivery.id })}
                    >
                      Retry
                    </Button>
                    <ConfirmButton
                      label="Drop"
                      title={`Drop this ${delivery.type} event?`}
                      description="The bot will never receive it."
                      confirm="Drop"
                      onConfirm={() => discard.mutateAsync({ botId, deliveryId: delivery.id })}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </FieldSet>
  );
}
