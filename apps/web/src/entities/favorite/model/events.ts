import { orpc, type EventHandler } from '@/shared/api';

const affectsFavorites = new Set([
  'favorite.changed',
  'channel.archived',
  'channel.member_left',
  'document.deleted',
  'issue.updated',
  'issue.deleted',
]);

export const handleFavoriteEvent: EventHandler = (event, { queryClient, workspaceId }) => {
  if (!affectsFavorites.has(event.type)) return;
  void queryClient.invalidateQueries({
    queryKey: orpc.favorites.list.key({ input: { workspaceId } }),
  });
};
