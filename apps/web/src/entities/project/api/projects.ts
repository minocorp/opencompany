import { orpc } from '@/shared/api';
import type { Outputs } from '@/shared/api';

export type Project = Outputs['projects']['get'];
export type ProjectStatus = Project['status'];
export type ProjectHealth = NonNullable<Project['health']>;
export type ProjectUpdate = Outputs['projectUpdates']['list'][number];

export const projectsQuery = (workspaceId: string) =>
  orpc.projects.list.queryOptions({ input: { workspaceId } });

export const projectQuery = (projectId: string) =>
  orpc.projects.get.queryOptions({ input: { projectId } });

export const projectUpdatesQuery = (projectId: string) =>
  orpc.projectUpdates.list.queryOptions({ input: { projectId } });
