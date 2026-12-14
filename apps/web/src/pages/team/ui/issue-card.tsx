import { useDraggable } from '@dnd-kit/core';
import { Link } from '@tanstack/react-router';
import { cn } from '@opencompany/ui/lib/utils';
import { LabelChip, PriorityIcon, type Issue, type Label } from '@/entities/issue';
import { MemberAvatar, type Member } from '@/entities/member';
import type { Workspace } from '@/entities/workspace';
import { formatDueDate, isOverdue } from '@/shared/lib';

export function IssueCard({
  issue,
  labels,
  assignee,
  workspace,
  overlay = false,
}: {
  issue: Issue;
  labels: Map<string, Label>;
  assignee: Member | undefined;
  workspace: Workspace;
  overlay?: boolean;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: issue.id,
    disabled: overlay,
  });
  return (
    <article
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className={cn(
        'relative grid gap-2 rounded-lg border bg-card p-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring',
        isDragging && 'opacity-40',
        overlay && 'rotate-1 shadow-lg',
      )}
    >
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="font-mono">{issue.identifier}</span>
        {assignee && <MemberAvatar member={assignee} className="ml-auto size-5" />}
      </div>
      <Link
        to="/$workspace/issue/$identifier"
        params={{ workspace: workspace.slug, identifier: issue.identifier }}
        className="line-clamp-3 font-medium outline-none after:absolute after:inset-0"
        draggable={false}
        tabIndex={-1}
      >
        {issue.title}
      </Link>
      <div className="flex flex-wrap items-center gap-1.5">
        <PriorityIcon priority={issue.priority} />
        {issue.labelIds.flatMap((labelId) => {
          const label = labels.get(labelId);
          return label ? [<LabelChip key={labelId} label={label} />] : [];
        })}
        {issue.dueDate && (
          <span
            className={cn(
              'text-xs text-muted-foreground',
              !issue.completedAt && isOverdue(issue.dueDate) && 'text-destructive',
            )}
          >
            {formatDueDate(issue.dueDate)}
          </span>
        )}
      </div>
    </article>
  );
}
