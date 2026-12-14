import { useSuspenseQuery } from '@tanstack/react-query';
import { orpc, type Outputs } from '@/shared/api';

export type Viewer = Outputs['users']['me'];

export const viewerQuery = () => orpc.users.me.queryOptions({ retry: false });

export const useViewer = () => useSuspenseQuery(viewerQuery()).data;
