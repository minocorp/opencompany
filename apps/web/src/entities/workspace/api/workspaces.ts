import { orpc, type Outputs } from '@/shared/api';

export type Workspace = Outputs['workspaces']['list'][number];

export const workspacesQuery = () => orpc.workspaces.list.queryOptions();
