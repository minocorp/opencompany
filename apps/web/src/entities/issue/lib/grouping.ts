import type { Issue, IssueStatus } from '../api/issues.ts';
import { categoryGroups } from './categories.ts';

type Statuses = { statuses: Pick<IssueStatus, 'id' | 'category'>[] };

export function issuesByCategory<T extends Pick<Issue, 'statusId'>>(
  teams: Statuses[],
  issues: T[],
) {
  const categoryOf = new Map(
    teams.flatMap((team) => team.statuses.map((status) => [status.id, status.category] as const)),
  );
  return categoryGroups.map(({ category, title, color }) => ({
    key: category,
    title,
    status: { category, color },
    issues: issues.filter((issue) => categoryOf.get(issue.statusId) === category),
    collapsed: category === 'completed' || category === 'canceled',
  }));
}
