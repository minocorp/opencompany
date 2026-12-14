import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from '@opencompany/ui/components/hover-card';
import { chipClassName } from '@/shared/ui';
import { formatDueDate } from '@/shared/lib';
import { issueQuery, teamsQuery } from '../api/issues.ts';
import { teamKeyOf } from '../lib/identifier.ts';
import { priorityLabel } from '../lib/priority.ts';
import { PriorityIcon } from './priority-icon.tsx';
import { StatusIcon } from './status-icon.tsx';

export function IssueChip({
  workspace,
  identifier,
}: {
  workspace: { id: string; slug: string };
  identifier: string;
}) {
  const { data: teams = [] } = useQuery(teamsQuery(workspace.id));
  const team = teams.find(({ key }) => key === teamKeyOf(identifier));
  const issue = useQuery({
    ...issueQuery(workspace.id, identifier),
    enabled: Boolean(team),
    retry: false,
  });
  if (!team || issue.isError) return identifier;
  const status = team.statuses.find(({ id }) => id === issue.data?.statusId);
  const link = (
    <Link
      to="/$workspace/issue/$identifier"
      params={{ workspace: workspace.slug, identifier }}
      className={chipClassName}
    />
  );

  return (
    <HoverCard>
      <HoverCardTrigger delay={400} render={link}>
        {status && <StatusIcon status={status} />}
        <span className="shrink-0 text-muted-foreground">{identifier}</span>
        {issue.data && <span className="truncate">{issue.data.title}</span>}
      </HoverCardTrigger>
      {issue.data && (
        <HoverCardContent className="grid gap-2">
          <p className="text-xs text-muted-foreground">
            {team.name} · {identifier}
          </p>
          <p className="font-medium">{issue.data.title}</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {status && (
              <span className="flex items-center gap-1">
                <StatusIcon status={status} className="size-3.5" /> {status.name}
              </span>
            )}
            {issue.data.priority > 0 && (
              <span className="flex items-center gap-1">
                <PriorityIcon priority={issue.data.priority} decorative />
                {priorityLabel(issue.data.priority)}
              </span>
            )}
            {issue.data.dueDate && <span>Due {formatDueDate(issue.data.dueDate)}</span>}
          </div>
        </HoverCardContent>
      )}
    </HoverCard>
  );
}
