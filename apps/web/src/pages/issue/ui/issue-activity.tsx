import { useQuery } from '@tanstack/react-query';
import { useMemo, type ReactNode } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import {
  IssueChip,
  issueActivityQuery,
  labelsQuery,
  priorityLabel,
  PriorityIcon,
  StatusIcon,
  statusOf,
  type Issue,
  type IssueActivity,
  type Team,
} from '@/entities/issue';
import { cycleName, cyclesQuery } from '@/entities/cycle';
import { MemberAvatar, unknownPerson, useMembers } from '@/entities/member';
import { projectsQuery } from '@/entities/project';
import type { Workspace } from '@/entities/workspace';
import { formatDueDate, formatRelative, formatTimestamp } from '@/shared/lib';
import type { ActivityItem } from '@/widgets/conversation';

const Strong = ({ children }: { children: ReactNode }) => (
  <span className="font-medium text-foreground">{children}</span>
);

const asText = (value: IssueActivity['to']) => (typeof value === 'string' ? value : null);
const asList = (value: IssueActivity['to']) => (Array.isArray(value) ? value : []);

export function useIssueActivity(
  issue: Issue | undefined,
  teams: Team[] | undefined,
  workspace: Workspace,
): ActivityItem[] {
  const team = teams?.find(({ id }) => id === issue?.teamId);
  const { data: activity = [] } = useQuery({
    ...issueActivityQuery(issue?.id ?? ''),
    enabled: Boolean(issue),
  });
  const { data: labels = [] } = useQuery(labelsQuery(workspace.id));
  const { data: projects = [] } = useQuery(projectsQuery(workspace.id));
  const { data: cycles = [] } = useQuery({
    ...cyclesQuery(team?.id ?? ''),
    enabled: Boolean(team),
  });
  const members = useMembers(workspace.id);

  return useMemo(() => {
    const person = (userId: string | null) =>
      (userId && members.byId.get(userId)?.name) ?? unknownPerson;
    const status = (statusId: string | null) => {
      const found =
        issue && teams && statusId
          ? statusOf(teams, { teamId: issue.teamId, statusId })
          : undefined;
      return found ? (
        <span className="inline-flex items-center gap-1 align-middle">
          <StatusIcon status={found} className="size-3.5" />
          <Strong>{found.name}</Strong>
        </span>
      ) : (
        <Strong>a removed status</Strong>
      );
    };
    const labelName = (labelId: string) =>
      labels.find(({ id }) => id === labelId)?.name ?? 'a removed label';

    const describe = (entry: IssueActivity): ReactNode => {
      const from = entry.from;
      const to = entry.to;
      switch (entry.field) {
        case 'created':
          return 'created the issue';
        case 'title':
          return (
            <>
              renamed this to <Strong>{asText(to)}</Strong>
            </>
          );
        case 'status':
          return (
            <>
              changed status from {status(asText(from))} to {status(asText(to))}
            </>
          );
        case 'priority':
          return to === 0 ? (
            'removed the priority'
          ) : (
            <>
              set priority to{' '}
              <span className="inline-flex items-center gap-1 align-middle">
                <PriorityIcon priority={Number(to)} className="size-3.5" />
                <Strong>{priorityLabel(Number(to))}</Strong>
              </span>
            </>
          );
        case 'assignee': {
          const next = asText(to);
          if (!next)
            return (
              <>
                unassigned <Strong>{person(asText(from))}</Strong>
              </>
            );
          if (next === entry.actorId) return 'self-assigned the issue';
          return (
            <>
              assigned <Strong>{person(next)}</Strong>
            </>
          );
        }
        case 'labels': {
          const before = asList(from);
          const after = asList(to);
          const added = after.filter((id) => !before.includes(id)).map(labelName);
          const removed = before.filter((id) => !after.includes(id)).map(labelName);
          return [
            added.length > 0 && (
              <span key="added">
                added {added.length === 1 ? 'label' : 'labels'} <Strong>{added.join(', ')}</Strong>
              </span>
            ),
            removed.length > 0 && (
              <span key="removed">
                {added.length > 0 && ' and '}
                removed <Strong>{removed.join(', ')}</Strong>
              </span>
            ),
          ];
        }
        case 'due_date': {
          const next = asText(to);
          return next ? (
            <>
              set the due date to <Strong>{formatDueDate(next)}</Strong>
            </>
          ) : (
            'removed the due date'
          );
        }
        case 'project': {
          const next = projects.find(({ id }) => id === asText(to));
          if (!asText(to)) return 'removed the project';
          return (
            <>
              moved this to <Strong>{next?.name ?? 'a removed project'}</Strong>
            </>
          );
        }
        case 'cycle': {
          const previous = cycles.find(({ id }) => id === asText(from));
          const next = cycles.find(({ id }) => id === asText(to));
          if (!entry.actorId && previous)
            return next ? (
              <>
                Carried over from <Strong>{cycleName(previous)}</Strong> to{' '}
                <Strong>{cycleName(next)}</Strong>
              </>
            ) : (
              <>
                Left unfinished in <Strong>{cycleName(previous)}</Strong>
              </>
            );
          return next ? (
            <>
              added this to <Strong>{cycleName(next)}</Strong>
            </>
          ) : (
            'removed the cycle'
          );
        }
        case 'parent': {
          const next = asText(to);
          return next ? (
            <>
              made this a sub-issue of <IssueChip workspace={workspace} identifier={next} />
            </>
          ) : (
            'removed the parent issue'
          );
        }
      }
    };

    return activity.map((entry) => {
      const actor = entry.actorId ? members.byId.get(entry.actorId) : undefined;
      return {
        id: entry.id,
        createdAt: entry.createdAt,
        content: (
          <p className="flex flex-wrap items-center gap-x-1.5 text-xs leading-6 text-muted-foreground">
            {actor && <MemberAvatar member={actor} className="size-4" />}
            {(entry.actorId || entry.field !== 'cycle') && <Strong>{person(entry.actorId)}</Strong>}
            <span>{describe(entry)}</span>
            <Tooltip>
              <TooltipTrigger render={<time dateTime={entry.createdAt.toISOString()} />}>
                · {formatRelative(entry.createdAt)}
              </TooltipTrigger>
              <TooltipContent>{formatTimestamp(entry.createdAt)}</TooltipContent>
            </Tooltip>
          </p>
        ),
      };
    });
  }, [activity, cycles, issue, labels, members.byId, projects, teams, workspace]);
}
