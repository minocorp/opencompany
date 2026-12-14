import { orpc, type Outputs } from '@/shared/api';

export type Viewer = Outputs['users']['me'];

export const viewerQuery = () => orpc.users.me.queryOptions({ retry: false });
