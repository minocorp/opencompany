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
  type Label,
  type Team,
} from '@/entities/issue';
import { cycleName, cyclesQuery, type Cycle } from '@/entities/cycle';
import { MemberAvatar, unknownPerson, useMembers, type Member } from '@/entities/member';
import { projectsQuery, type Project } from '@/entities/project';
import type { Workspace } from '@/entities/workspace';
import { formatDueDate, formatRelative, formatTimestamp } from '@/shared/lib';
import type { ActivityItem } from '@/widgets/conversation';

/** What a line of the activity needs to name the things it mentions. */
type Lookup = {
  issue: Issue | undefined;
  teams: Team[] | undefined;
  workspace: Workspace;
  labels: Label[];
  projects: Project[];
  cycles: Cycle[];
  members: Map<string, Member>;
};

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
  const members = useMembers(workspace.id).byId;

  return useMemo(() => {
    const lookup: Lookup = { issue, teams, workspace, labels, projects, cycles, members };
    return activity.map((entry) => ({
      id: entry.id,
      createdAt: entry.createdAt,
      content: <ActivityLine entry={entry} lookup={lookup} />,
    }));
  }, [activity, cycles, issue, labels, members, projects, teams, workspace]);
}

function ActivityLine({ entry, lookup }: { entry: IssueActivity; lookup: Lookup }) {
  const actor = entry.actorId ? lookup.members.get(entry.actorId) : undefined;
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 text-xs leading-6 wrap-anywhere text-muted-foreground">
      {actor && <MemberAvatar member={actor} size="xs" />}
      {(entry.actorId || entry.field !== 'cycle') && (
        <Strong>{personName(lookup, entry.actorId)}</Strong>
      )}
      <span>
        <Change entry={entry} lookup={lookup} />
      </span>
      <Tooltip>
        <TooltipTrigger render={<time dateTime={entry.createdAt.toISOString()} />}>
          · {formatRelative(entry.createdAt)}
        </TooltipTrigger>
        <TooltipContent>{formatTimestamp(entry.createdAt)}</TooltipContent>
      </Tooltip>
    </p>
  );
}

const personName = ({ members }: Lookup, userId: string | null) =>
  (userId && members.get(userId)?.name) || unknownPerson;

function StatusName({ lookup, statusId }: { lookup: Lookup; statusId: string | null }) {
  const { issue, teams } = lookup;
  const found =
    issue && teams && statusId ? statusOf(teams, { teamId: issue.teamId, statusId }) : undefined;
  if (!found) return <Strong>a removed status</Strong>;
  return (
    <span className="inline-flex items-center gap-1 align-middle">
      <StatusIcon status={found} className="size-3.5" />
      <Strong>{found.name}</Strong>
    </span>
  );
}

function Change({ entry, lookup }: { entry: IssueActivity; lookup: Lookup }) {
  const { from, to } = entry;
  const labelName = (labelId: string) =>
    lookup.labels.find(({ id }) => id === labelId)?.name ?? 'a removed label';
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
          changed status from <StatusName lookup={lookup} statusId={asText(from)} /> to{' '}
          <StatusName lookup={lookup} statusId={asText(to)} />
        </>
      );
    case 'priority':
      if (to === 0) return 'removed the priority';
      return (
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
            unassigned <Strong>{personName(lookup, asText(from))}</Strong>
          </>
        );
      if (next === entry.actorId) return 'self-assigned the issue';
      return (
        <>
          assigned <Strong>{personName(lookup, next)}</Strong>
        </>
      );
    }
    case 'labels': {
      const before = asList(from);
      const after = asList(to);
      const added = after.filter((id) => !before.includes(id)).map(labelName);
      const removed = before.filter((id) => !after.includes(id)).map(labelName);
      return (
        <>
          {added.length > 0 && (
            <>
              added {added.length === 1 ? 'label' : 'labels'} <Strong>{added.join(', ')}</Strong>
            </>
          )}
          {added.length > 0 && removed.length > 0 && ' and '}
          {removed.length > 0 && (
            <>
              removed <Strong>{removed.join(', ')}</Strong>
            </>
          )}
        </>
      );
    }
    case 'due_date': {
      const next = asText(to);
      if (!next) return 'removed the due date';
      return (
        <>
          set the due date to <Strong>{formatDueDate(next)}</Strong>
        </>
      );
    }
    case 'project': {
      const next = asText(to);
      if (!next) return 'removed the project';
      return (
        <>
          moved this to{' '}
          <Strong>
            {lookup.projects.find(({ id }) => id === next)?.name ?? 'a removed project'}
          </Strong>
        </>
      );
    }
    case 'cycle': {
      const previous = lookup.cycles.find(({ id }) => id === asText(from));
      const next = lookup.cycles.find(({ id }) => id === asText(to));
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
      if (!next) return 'removed the cycle';
      return (
        <>
          added this to <Strong>{cycleName(next)}</Strong>
        </>
      );
    }
    case 'parent': {
      const next = asText(to);
      if (!next) return 'removed the parent issue';
      return (
        <>
          made this a sub-issue of <IssueChip workspace={lookup.workspace} identifier={next} />
        </>
      );
    }
  }
}
