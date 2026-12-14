import type { ReactNode } from 'react';
import {
  DueDatePicker,
  LabelPicker,
  PriorityPicker,
  StatusPicker,
  useUpdateIssue,
  type Issue,
  type Team,
} from '@/entities/issue';
import { CyclePicker } from '@/entities/cycle';
import { MemberPicker, useMembers } from '@/entities/member';
import { ProjectPicker } from '@/entities/project';
import type { Workspace } from '@/entities/workspace';
import { formatDate } from '@/shared/lib';

function Property({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[5.5rem_1fr] items-center gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function IssueProperties({
  issue,
  team,
  workspace,
}: {
  issue: Issue;
  team: Team;
  workspace: Workspace;
}) {
  const update = useUpdateIssue();
  const members = useMembers(workspace.id);
  const creator = issue.creatorId ? members.byId.get(issue.creatorId) : undefined;
  return (
    <div className="grid gap-1 text-sm">
      <Property label="Status">
        <StatusPicker
          statuses={team.statuses}
          value={issue.statusId}
          onChange={(statusId) => update(issue, { statusId })}
        />
      </Property>
      <Property label="Priority">
        <PriorityPicker
          value={issue.priority}
          onChange={(priority) => update(issue, { priority })}
        />
      </Property>
      <Property label="Assignee">
        <MemberPicker
          workspaceId={workspace.id}
          value={issue.assigneeId}
          onChange={(assigneeId) => update(issue, { assigneeId })}
          emptyLabel="Unassigned"
          placeholder="Assign to…"
        />
      </Property>
      <Property label="Labels">
        <LabelPicker
          workspaceId={workspace.id}
          value={issue.labelIds}
          onChange={(labelIds) => update(issue, { labelIds })}
        />
      </Property>
      <Property label="Due date">
        <DueDatePicker value={issue.dueDate} onChange={(dueDate) => update(issue, { dueDate })} />
      </Property>
      <Property label="Project">
        <ProjectPicker
          workspaceId={workspace.id}
          value={issue.projectId}
          onChange={(projectId) => update(issue, { projectId })}
        />
      </Property>
      {(team.cycleWeeks !== null || issue.cycleId) && (
        <Property label="Cycle">
          <CyclePicker
            teamId={team.id}
            value={issue.cycleId}
            onChange={(cycleId) => update(issue, { cycleId })}
          />
        </Property>
      )}
      <p className="mt-3 px-2 text-xs text-muted-foreground">
        Created by {creator?.name ?? 'someone'} on {formatDate(issue.createdAt)}
      </p>
    </div>
  );
}
