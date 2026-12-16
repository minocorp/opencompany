import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { favoritesQuery, type Favorite, type FavoriteTarget } from '@/entities/favorite';
import { orpc, toastError } from '@/shared/api';

const matches = (favorite: Favorite, target: FavoriteTarget) =>
  'channelId' in target
    ? favorite.channelId === target.channelId
    : 'documentId' in target
      ? favorite.documentId === target.documentId
      : favorite.issue?.id === target.issueId;

export function useRemoveFavorite(workspaceId: string) {
  const queryClient = useQueryClient();
  const query = favoritesQuery(workspaceId);
  return useMutation(
    orpc.favorites.remove.mutationOptions({
      onError: toastError,
      onSettled: () => queryClient.invalidateQueries({ queryKey: query.queryKey }),
      onMutate: ({ favoriteId }) =>
        queryClient.setQueryData(query.queryKey, (current) =>
          current?.filter(({ id }) => id !== favoriteId),
        ),
    }),
  );
}

export function useFavorite(workspaceId: string, target: FavoriteTarget) {
  const queryClient = useQueryClient();
  const query = favoritesQuery(workspaceId);
  const { data: favorites = [] } = useQuery(query);
  const favorite = favorites.find((candidate) => matches(candidate, target));
  const add = useMutation(
    orpc.favorites.add.mutationOptions({
      onError: toastError,
      onSettled: () => queryClient.invalidateQueries({ queryKey: query.queryKey }),
      onSuccess: (added) =>
        queryClient.setQueryData(query.queryKey, (current) =>
          current?.some(({ id }) => id === added.id) ? current : [...(current ?? []), added],
        ),
    }),
  );
  const remove = useRemoveFavorite(workspaceId);

  const toggle = () => {
    if (favorite) remove.mutate({ favoriteId: favorite.id });
    else add.mutate(target);
  };
  return { favorite: Boolean(favorite), toggle };
}
