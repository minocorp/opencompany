import { keepPreviousData } from '@tanstack/react-query';
import { orpc } from '@/shared/api';

const pageSize = 20;

/**
 * Both queries keep the last results on screen while the next ones load. Clearing the box drops
 * them, so a new search never shows the old results under its own highlights.
 */
export const searchQuery = (workspaceId: string, query: string) => ({
  ...orpc.search.messages.infiniteOptions({
    input: (before: string | undefined) => ({ workspaceId, query, before, limit: pageSize }),
    initialPageParam: undefined,
    getNextPageParam: (page) => (page.length === pageSize ? page.at(-1)!.id : undefined),
    enabled: query.length > 0,
  }),
  ...(query && { placeholderData: keepPreviousData }),
});

export const pageSearchQuery = (workspaceId: string, query: string) => ({
  ...orpc.documents.search.queryOptions({ input: { workspaceId, query, limit: 5 } }),
  enabled: query.length > 0,
  ...(query && { placeholderData: keepPreviousData }),
});
