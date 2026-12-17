import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { PlusIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { cn } from '@opencompany/ui/lib/utils';
import {
  StatusIcon,
  useUpdateIssue,
  type Issue,
  type IssueStatus,
  type Label,
  type Team,
} from '@/entities/issue';
import { useMembers } from '@/entities/member';
import type { Workspace } from '@/entities/workspace';
import { IssueCard } from './issue-card.tsx';

export function IssueBoard({
  team,
  issues,
  labels,
  workspace,
  onCreate,
}: {
  team: Team;
  issues: Issue[];
  labels: Map<string, Label>;
  workspace: Workspace;
  onCreate: (statusId: string) => void;
}) {
  const update = useUpdateIssue();
  const members = useMembers(workspace.id);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );
  const inStatus = (status: IssueStatus) => issues.filter((issue) => issue.statusId === status.id);
  const dragging = issues.find((issue) => issue.id === draggingId);
  const card = (issue: Issue, overlay = false) => (
    <IssueCard
      key={issue.id}
      issue={issue}
      labels={labels}
      assignee={issue.assigneeId ? members.byId.get(issue.assigneeId) : undefined}
      workspace={workspace}
      overlay={overlay}
    />
  );

  const drop = ({ active, over }: DragEndEvent) => {
    setDraggingId(null);
    const issue = issues.find(({ id }) => id === active.id);
    if (!issue || !over || over.id === issue.statusId) return;
    update(issue, { statusId: String(over.id) });
  };

  return (
    <DndContext
      sensors={sensors}
      onDragStart={({ active }) => setDraggingId(String(active.id))}
      onDragCancel={() => setDraggingId(null)}
      onDragEnd={drop}
    >
      <div className="flex h-full min-h-0 gap-3 overflow-x-auto px-4 py-3">
        {team.statuses.map((status) => (
          <Column
            key={status.id}
            status={status}
            count={inStatus(status).length}
            onCreate={() => onCreate(status.id)}
          >
            {inStatus(status).map((issue) => card(issue))}
          </Column>
        ))}
      </div>
      <DragOverlay>{dragging && card(dragging, true)}</DragOverlay>
    </DndContext>
  );
}

function Column({
  status,
  count,
  onCreate,
  children,
}: {
  status: IssueStatus;
  count: number;
  onCreate: () => void;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status.id });
  return (
    <section
      ref={setNodeRef}
      aria-label={status.name}
      className={cn(
        'flex w-72 shrink-0 flex-col rounded-xl bg-muted/40 transition-colors',
        isOver && 'bg-muted',
      )}
    >
      <header className="flex h-9 items-center gap-2 px-3 text-sm">
        <StatusIcon status={status} />
        <h2 className="min-w-0 truncate font-medium">{status.name}</h2>
        <span className="text-muted-foreground tabular-nums">{count}</span>
        <Button
          variant="ghost"
          size="icon-xs"
          className="-mr-1.5 ml-auto"
          aria-label={`New issue in ${status.name}`}
          onClick={onCreate}
        >
          <PlusIcon />
        </Button>
      </header>
      <div className="grid min-h-0 flex-1 auto-rows-min gap-2 overflow-y-auto px-2 pb-2">
        {children}
      </div>
    </section>
  );
}
