import { CircleDashedIcon, SignalIcon, TagIcon, UserRoundIcon, XIcon } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import type { ComponentProps, ReactNode } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  labelsQuery,
  priorities,
  PriorityIcon,
  StatusIcon,
  useUpdateIssue,
  type Issue,
  type Team,
} from '@/entities/issue';
import { MemberAvatar, useMembers } from '@/entities/member';
import type { Workspace } from '@/entities/workspace';
import { OptionPicker } from '@/shared/ui';

function Trigger({
  icon,
  children,
  ...props
}: ComponentProps<typeof Button> & { icon: ReactNode }) {
  return (
    <Button variant="ghost" size="sm" {...props}>
      {icon}
      <span className="max-sm:sr-only">{children}</span>
    </Button>
  );
}

export function BulkActions({
  issues,
  teams,
  workspace,
  onClear,
}: {
  issues: Issue[];
  teams: Map<string, Team>;
  workspace: Workspace;
  onClear: () => void;
}) {
  const update = useUpdateIssue();
  const members = useMembers(workspace.id);
  const { data: labels = [] } = useQuery(labelsQuery(workspace.id));
  const involved = [...new Set(issues.map(({ teamId }) => teamId))].flatMap(
    (teamId) => teams.get(teamId) ?? [],
  );
  const statuses = (involved[0]?.statuses ?? []).filter((status) =>
    involved.every((team) => team.statuses.some(({ name }) => name === status.name)),
  );
  const each = (change: (issue: Issue) => Parameters<typeof update>[1]) => {
    for (const issue of issues) update(issue, change(issue));
  };
  const everyHasLabel = (labelId: string) =>
    issues.every((issue) => issue.labelIds.includes(labelId));

  return (
    <div
      role="toolbar"
      aria-label="Selected issues"
      className="fixed bottom-6 left-1/2 z-30 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-1 rounded-xl bg-popover p-1 pl-3 shadow-dialog md:left-[calc(50%+var(--sidebar-width)/2)] motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2"
    >
      <span className="pr-2 text-sm font-medium tabular-nums">{issues.length} selected</span>
      {statuses.length > 0 && (
        <OptionPicker
          placeholder="Change status…"
          align="center"
          trigger={<Trigger icon={<CircleDashedIcon />}>Status</Trigger>}
          options={statuses.map((status) => ({
            value: status.name,
            label: status.name,
            icon: <StatusIcon status={status} />,
          }))}
          selected={() => false}
          onSelect={(name) =>
            each((issue) => ({
              statusId: teams.get(issue.teamId)!.statuses.find((status) => status.name === name)!
                .id,
            }))
          }
        />
      )}
      <OptionPicker
        placeholder="Set priority…"
        align="center"
        trigger={<Trigger icon={<SignalIcon />}>Priority</Trigger>}
        options={priorities.map((priority) => ({
          value: priority.value,
          label: priority.label,
          icon: <PriorityIcon priority={priority.value} decorative />,
        }))}
        selected={() => false}
        onSelect={(priority) => each(() => ({ priority }))}
      />
      <OptionPicker<string | null>
        placeholder="Assign to…"
        align="center"
        trigger={<Trigger icon={<UserRoundIcon />}>Assignee</Trigger>}
        options={[
          { value: null, label: 'Unassigned', icon: <UserRoundIcon /> },
          ...members.list.map((member) => ({
            value: member.userId,
            label: member.name,
            icon: <MemberAvatar member={member} size="xs" />,
          })),
        ]}
        selected={() => false}
        onSelect={(assigneeId) => each(() => ({ assigneeId }))}
      />
      {labels.length > 0 && (
        <OptionPicker
          multiple
          placeholder="Toggle labels…"
          align="center"
          trigger={<Trigger icon={<TagIcon />}>Labels</Trigger>}
          options={labels.map((label) => ({
            value: label.id,
            label: label.name,
            icon: (
              <span
                aria-hidden
                className="size-2.5 rounded-full"
                style={{ backgroundColor: label.color }}
              />
            ),
          }))}
          selected={everyHasLabel}
          onSelect={(labelId) => {
            const remove = everyHasLabel(labelId);
            each((issue) => ({
              labelIds: remove
                ? issue.labelIds.filter((id) => id !== labelId)
                : [...new Set([...issue.labelIds, labelId])],
            }));
          }}
        />
      )}
      <Button size="icon-sm" variant="ghost" aria-label="Clear selection" onClick={onClear}>
        <XIcon />
      </Button>
    </div>
  );
}
