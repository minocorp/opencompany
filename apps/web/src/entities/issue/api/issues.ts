import { orpc, type Inputs, type Outputs } from '@/shared/api';

export type Issue = Outputs['issues']['get'];
export type Team = Outputs['teams']['list'][number];
export type IssueStatus = Team['statuses'][number];
export type StatusCategory = IssueStatus['category'];
export type Label = Outputs['labels']['list'][number];
export type IssueActivity = Outputs['issues']['activity'][number];
type IssueFilters = Omit<Inputs['issues']['list'], 'workspaceId'>;

export const teamsQuery = (workspaceId: string) =>
  orpc.teams.list.queryOptions({ input: { workspaceId } });

export const labelsQuery = (workspaceId: string) =>
  orpc.labels.list.queryOptions({ input: { workspaceId } });

export const issuesQuery = (workspaceId: string, filters: IssueFilters = {}) =>
  orpc.issues.list.queryOptions({ input: { workspaceId, ...filters } });

export const issueQuery = (workspaceId: string, identifier: string) =>
  orpc.issues.find.queryOptions({ input: { workspaceId, identifier } });

export const issueActivityQuery = (issueId: string) =>
  orpc.issues.activity.queryOptions({ input: { issueId } });
