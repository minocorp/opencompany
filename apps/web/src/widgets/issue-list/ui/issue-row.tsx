import { Link } from '@tanstack/react-router';
import { MessageSquareIcon } from 'lucide-react';
import { Checkbox } from '@opencompany/ui/components/checkbox';
import { cn } from '@opencompany/ui/lib/utils';
import {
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
import { formatDueDate, isOverdue } from '@/shared/lib';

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
  const done = issue.completedAt !== null || issue.canceledAt !== null;
  return (
    <div
      data-issue-row={issue.id}
      className={cn(
        'group/issue relative flex h-11 items-center gap-1 border-b pr-3 pl-1 hover:bg-muted/40 has-[a:focus-visible]:bg-muted has-[a:focus-visible]:shadow-[inset_2px_0_0_var(--color-primary)]',
        selected && 'bg-primary/5 hover:bg-primary/10',
      )}
    >
      <div className="relative z-10 flex w-6 shrink-0 items-center justify-center">
        <Checkbox
          aria-label={`Select ${issue.identifier}`}
          checked={selected}
          onCheckedChange={(_checked, details) =>
            onSelect(details.event instanceof MouseEvent && details.event.shiftKey)
          }
          className={cn(
            !selecting && 'opacity-0 group-hover/issue:opacity-100 focus-visible:opacity-100',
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
      <span className="w-16 shrink-0 truncate font-mono text-xs text-muted-foreground">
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
          'min-w-0 flex-1 truncate text-sm outline-none after:absolute after:inset-0',
          'focus-visible:outline-none',
          done && 'text-muted-foreground',
        )}
      >
        {issue.title}
      </Link>
      <div className="hidden shrink-0 items-center gap-1 sm:flex">
        {issue.labelIds.flatMap((labelId) => {
          const label = labels.get(labelId);
          return label ? [<LabelChip key={labelId} label={label} />] : [];
        })}
      </div>
      {issue.commentCount > 0 && (
        <span className="hidden shrink-0 items-center gap-1 text-xs text-muted-foreground sm:flex">
          <MessageSquareIcon className="size-3.5" />
          {issue.commentCount}
        </span>
      )}
      {issue.dueDate && (
        <span
          className={cn(
            'shrink-0 text-xs text-muted-foreground',
            !done && isOverdue(issue.dueDate) && 'text-destructive',
          )}
        >
          {formatDueDate(issue.dueDate)}
        </span>
      )}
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
