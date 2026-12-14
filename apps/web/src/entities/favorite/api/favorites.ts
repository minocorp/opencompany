import { orpc, type Inputs, type Outputs } from '@/shared/api';

export type Favorite = Outputs['favorites']['list'][number];

export type FavoriteTarget = Inputs['favorites']['add'];

export const favoritesQuery = (workspaceId: string) =>
  orpc.favorites.list.queryOptions({ input: { workspaceId } });
