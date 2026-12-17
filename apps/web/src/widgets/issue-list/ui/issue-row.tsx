import { Link } from '@tanstack/react-router';
import { MessageSquareIcon } from 'lucide-react';
import { Checkbox } from '@opencompany/ui/components/checkbox';
import { cn } from '@opencompany/ui/lib/utils';
import {
  DueDate,
  isFinished,
  LabelChip,
  PriorityPicker,
  StatusPicker,
  useUpdateIssue,
  type Issue,
  type Label,
  type Team,
} from '@/entities/issue';
import { MemberPicker } from '@/entities/member';
import type { Workspace } from '@/entities/workspace';

export function IssueRow({
  issue,
  team,
  labels,
  workspace,
  selected,
  selecting,
  onSelect,
}: {
  issue: Issue;
  team: Team | undefined;
  labels: Map<string, Label>;
  workspace: Workspace;
  selected: boolean;
  selecting: boolean;
  onSelect: (range: boolean) => void;
}) {
  const update = useUpdateIssue();
  const done = isFinished(issue);
  const issueLabels = issue.labelIds.flatMap((labelId) => labels.get(labelId) ?? []);
  return (
    <div
      data-issue-row={issue.id}
      className={cn(
        'group/issue relative flex h-9 items-center gap-3 px-4 hover:bg-muted/60',
        selected && 'bg-primary/5 hover:bg-primary/10',
      )}
    >
      <div className="absolute inset-y-0 left-0 z-10 flex w-4 items-center justify-center">
        <Checkbox
          aria-label={`Select ${issue.identifier}`}
          checked={selected}
          onCheckedChange={(_checked, details) =>
            onSelect(details.event instanceof MouseEvent && details.event.shiftKey)
          }
          className={cn(
            !selecting &&
              'pointer-fine:opacity-0 pointer-fine:group-hover/issue:opacity-100 pointer-fine:focus-visible:opacity-100',
          )}
        />
      </div>
      <div data-picker="priority" className="relative z-10 flex items-center">
        <PriorityPicker
          variant="icon"
          value={issue.priority}
          onChange={(priority) => update(issue, { priority })}
        />
      </div>
      <span className="w-14 shrink-0 truncate text-xs text-muted-foreground tabular-nums">
        {issue.identifier}
      </span>
      {team && (
        <div data-picker="status" className="relative z-10 flex items-center">
          <StatusPicker
            variant="icon"
            statuses={team.statuses}
            value={issue.statusId}
            onChange={(statusId) => update(issue, { statusId })}
          />
        </div>
      )}
      <Link
        to="/$workspace/issue/$identifier"
        params={{ workspace: workspace.slug, identifier: issue.identifier }}
        className={cn(
          'min-w-0 flex-1 truncate text-sm after:absolute after:inset-0',
          done && 'text-muted-foreground',
        )}
      >
        {issue.title}
      </Link>
      {issueLabels.length > 0 && (
        <div className="hidden max-w-48 min-w-0 auto-cols-[minmax(0,max-content)] grid-flow-col items-center gap-1 sm:grid">
          {issueLabels.slice(0, 2).map((label) => (
            <LabelChip key={label.id} label={label} />
          ))}
          {issueLabels.length > 2 && (
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              +{issueLabels.length - 2}
            </span>
          )}
        </div>
      )}
      {issue.commentCount > 0 && (
        <span className="hidden shrink-0 items-center gap-1 text-xs text-muted-foreground sm:flex">
          <MessageSquareIcon className="size-3.5" />
          {issue.commentCount}
        </span>
      )}
      <DueDate issue={issue} />
      <div data-picker="assignee" className="relative z-10 flex items-center">
        <MemberPicker
          variant="icon"
          workspaceId={workspace.id}
          value={issue.assigneeId}
          onChange={(assigneeId) => update(issue, { assigneeId })}
          emptyLabel="Unassigned"
          placeholder="Assign to…"
        />
      </div>
    </div>
  );
}
