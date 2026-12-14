import { orpc, type Outputs } from '@/shared/api';

export type Category = Outputs['categories']['list'][number];

export const categoriesQuery = (workspaceId: string) =>
  orpc.categories.list.queryOptions({ input: { workspaceId } });
