import { useDraggable } from '@dnd-kit/core';
import { Link } from '@tanstack/react-router';
import { GripVerticalIcon } from 'lucide-react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { cn } from '@opencompany/ui/lib/utils';
import { DueDate, LabelChip, PriorityIcon, type Issue, type Label } from '@/entities/issue';
import { MemberAvatar, type Member } from '@/entities/member';
import type { Workspace } from '@/entities/workspace';

/**
 * The whole card drags with a pointer. The grip is for touch and the keyboard: it is the one
 * stop that starts a drag, so the issue link stays an ordinary link.
 */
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
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: issue.id,
    disabled: overlay,
  });
  // dnd-kit types its handlers loosely: pointer starts a drag from the card, keys from the grip.
  const { onPointerDown, onKeyDown } = (listeners ?? {}) as {
    onPointerDown?: (event: PointerEvent<HTMLElement>) => void;
    onKeyDown?: (event: KeyboardEvent<HTMLButtonElement>) => void;
  };
  const issueLabels = issue.labelIds.flatMap((labelId) => labels.get(labelId) ?? []);
  const hasDetails = issue.priority > 0 || issueLabels.length > 0 || issue.dueDate;
  return (
    <article
      ref={setNodeRef}
      {...(onPointerDown && { onPointerDown })}
      className={cn(
        'group/card relative grid gap-2 rounded-lg bg-background p-3 text-sm',
        isDragging && 'opacity-40',
        overlay && 'rotate-1 shadow-dialog',
      )}
    >
      <div className="flex min-h-6 items-center gap-2 text-xs text-muted-foreground">
        <span className="tabular-nums">{issue.identifier}</span>
        <div className="ml-auto flex items-center gap-1">
          {assignee && <MemberAvatar member={assignee} size="xs" />}
          {!overlay && (
            <Button
              ref={setActivatorNodeRef}
              {...attributes}
              {...(onKeyDown && { onKeyDown })}
              variant="ghost"
              size="icon-xs"
              aria-label={`Move ${issue.identifier}`}
              className="relative z-10 -mr-1.5 touch-none pointer-fine:opacity-0 pointer-fine:group-focus-within/card:opacity-100 pointer-fine:group-hover/card:opacity-100"
            >
              <GripVerticalIcon />
            </Button>
          )}
        </div>
      </div>
      <Link
        to="/$workspace/issue/$identifier"
        params={{ workspace: workspace.slug, identifier: issue.identifier }}
        className="line-clamp-3 font-medium after:absolute after:inset-0"
        draggable={false}
      >
        {issue.title}
      </Link>
      {hasDetails && (
        <div className="flex flex-wrap items-center gap-1.5">
          {issue.priority > 0 && <PriorityIcon priority={issue.priority} />}
          {issueLabels.map((label) => (
            <LabelChip key={label.id} label={label} />
          ))}
          <DueDate issue={issue} />
        </div>
      )}
    </article>
  );
}
