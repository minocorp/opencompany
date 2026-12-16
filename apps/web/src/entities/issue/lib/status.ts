import type { Issue, Team } from '../api/issues.ts';

export const statusOf = (teams: Team[], issue: Pick<Issue, 'teamId' | 'statusId'>) =>
  teams.find(({ id }) => id === issue.teamId)?.statuses.find(({ id }) => id === issue.statusId);

export const defaultStatus = (team: Team) =>
  team.statuses.find(({ category }) => category === 'unstarted') ?? team.statuses[0]!;
