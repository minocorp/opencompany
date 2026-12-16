import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { toastError } from './errors.ts';
import { invalidateSoon } from './invalidate.ts';

type Item = { id: string };

export function useOptimisticUpdate<IdKey extends string>({
  idKey,
  all,
  list,
  one,
}: {
  idKey: IdKey;
  all: QueryKey;
  list: QueryKey;
  one: QueryKey;
}) {
  const queryClient = useQueryClient();
  return {
    onMutate: async ({ [idKey]: id, ...changes }: Record<IdKey, string>) => {
      await queryClient.cancelQueries({ queryKey: all });
      const defined = Object.fromEntries(
        Object.entries(changes).filter(([, value]) => value !== undefined),
      );
      const apply = (item: Item) => (item.id === id ? { ...item, ...defined } : item);
      queryClient.setQueriesData<Item[]>({ queryKey: list }, (items) => items?.map(apply));
      queryClient.setQueriesData<Item>({ queryKey: one }, (item) => (item ? apply(item) : item));
    },
    onError: toastError,
    onSettled: () => invalidateSoon(queryClient, all),
  };
}
