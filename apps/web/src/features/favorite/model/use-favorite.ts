import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { favoritesQuery, type Favorite, type FavoriteTarget } from '@/entities/favorite';
import { errorMessage, orpc } from '@/shared/api';

const matches = (favorite: Favorite, target: FavoriteTarget) =>
  'channelId' in target
    ? favorite.channelId === target.channelId
    : 'documentId' in target
      ? favorite.documentId === target.documentId
      : favorite.issue?.id === target.issueId;

export function useFavorite(workspaceId: string, target: FavoriteTarget) {
  const queryClient = useQueryClient();
  const query = favoritesQuery(workspaceId);
  const { data: favorites = [] } = useQuery(query);
  const favorite = favorites.find((candidate) => matches(candidate, target));
  const settle = {
    onError: (error: unknown) => toast.error(errorMessage(error)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: query.queryKey }),
  };
  const add = useMutation(
    orpc.favorites.add.mutationOptions({
      ...settle,
      onSuccess: (added) =>
        queryClient.setQueryData(query.queryKey, (current) =>
          current?.some(({ id }) => id === added.id) ? current : [...(current ?? []), added],
        ),
    }),
  );
  const remove = useMutation(
    orpc.favorites.remove.mutationOptions({
      ...settle,
      onMutate: ({ favoriteId }) =>
        queryClient.setQueryData(query.queryKey, (current) =>
          current?.filter(({ id }) => id !== favoriteId),
        ),
    }),
  );

  const toggle = () => {
    if (favorite) remove.mutate({ favoriteId: favorite.id });
    else add.mutate(target);
  };
  return { favorite: Boolean(favorite), toggle };
}
