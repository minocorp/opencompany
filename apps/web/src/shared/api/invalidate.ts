import type { QueryClient, QueryKey } from '@tanstack/react-query';

const pending = new WeakMap<QueryClient, Map<string, QueryKey>>();

export function invalidateSoon(queryClient: QueryClient, queryKey: QueryKey) {
  let keys = pending.get(queryClient);
  if (!keys) {
    const batch = new Map<string, QueryKey>();
    keys = batch;
    pending.set(queryClient, batch);
    requestAnimationFrame(() => {
      pending.delete(queryClient);
      for (const key of batch.values()) void queryClient.invalidateQueries({ queryKey: key });
    });
  }
  keys.set(JSON.stringify(queryKey), queryKey);
}
