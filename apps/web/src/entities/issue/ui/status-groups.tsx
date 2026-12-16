import type { Issue, StatusCategory, Team } from '../api/issues.ts';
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
