import type { Issue, StatusCategory, Team } from '../api/issues.ts';
import { issuesByCategory } from '../lib/grouping.ts';
import { StatusIcon } from './status-icon.tsx';

export function statusGroups(
  team: Team,
  issues: Issue[],
  {
    collapse,
    onCreate,
  }: { collapse: StatusCategory[]; onCreate?: ((statusId: string) => void) | false },
) {
  return team.statuses.map((status) => ({
    key: status.id,
    title: status.name,
    icon: <StatusIcon status={status} />,
    issues: issues.filter((issue) => issue.statusId === status.id),
    ...(onCreate && { onCreate: () => onCreate(status.id) }),
    collapsed: collapse.includes(status.category),
  }));
}

/** Issues of any teams, grouped under the five status categories. */
export function groupsByCategory(teams: Team[], issues: Issue[]) {
  return issuesByCategory(teams, issues).map(({ status, ...group }) => ({
    ...group,
    icon: <StatusIcon status={status} />,
  }));
}
