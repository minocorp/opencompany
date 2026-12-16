import type { Workspace } from '../api/workspaces.ts';

export const isManager = (workspace: Pick<Workspace, 'role'>) => workspace.role !== 'member';

export const canManage = (
  workspace: Pick<Workspace, 'role'>,
  ownerId: string | null,
  viewerId: string,
) => ownerId === viewerId || isManager(workspace);
