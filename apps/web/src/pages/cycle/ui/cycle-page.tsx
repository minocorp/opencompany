import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@opencompany/ui/components/empty';
import {
  countdownOf,
  cycleName,
  cycleRange,
  cyclesQuery,
  percentDone,
  phaseOf,
  type Cycle,
} from '@/entities/cycle';
import { issuesQuery, statusGroups, useTeam, type Team } from '@/entities/issue';
import type { Workspace } from '@/entities/workspace';
import { openCreateIssue, useIssueDefaults } from '@/features/create-issue';
import { useDocumentTitle } from '@/shared/lib';
import { Loading, LoadError } from '@/shared/ui';
import { IssueList } from '@/widgets/issue-list';
import { CreateAction, PageHeader, PageStatus } from '@/widgets/page-header';
import { BurnUpChart } from './burn-up-chart.tsx';

export function CyclePage({
  workspace,
  teamKey,
  number,
}: {
  workspace: Workspace;
  teamKey: string;
  number: string;
}) {
  const { team, query } = useTeam(workspace.id, teamKey);
  const cycles = useQuery({ ...cyclesQuery(team?.id ?? ''), enabled: Boolean(team) });
  const cycle = cycles.data?.find((entry) => entry.number === Number(number));
  useDocumentTitle(team && `${team.name} · Cycle ${number}`, workspace.name);
  useIssueDefaults({
    teamId: team?.id,
    cycleId: cycle && phaseOf(cycle) !== 'past' ? cycle.id : undefined,
  });

  if (!team)
    return (
      <PageStatus
        query={query}
        notFound={{
          title: 'Team not found',
          description: `There is no team with the key ${teamKey}.`,
        }}
      />
    );
  if (!cycle)
    return (
      <PageStatus
        query={cycles}
        notFound={{ title: 'Cycle not found', description: `${teamKey} has no cycle ${number}.` }}
      />
    );
  return <CycleView workspace={workspace} team={team} cycle={cycle} />;
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-lg font-semibold tabular-nums">{children}</span>
    </div>
  );
}

function CycleView({ workspace, team, cycle }: { workspace: Workspace; team: Team; cycle: Cycle }) {
  const countdown = countdownOf(cycle);
  const open = phaseOf(cycle) !== 'past';
  const create = (statusId?: string) =>
    openCreateIssue({ teamId: team.id, cycleId: cycle.id, ...(statusId && { statusId }) });

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        parents={[
          <Link
            key="team"
            to="/$workspace/team/$teamKey"
            params={{ workspace: workspace.slug, teamKey: team.key }}
          >
            {team.name}
          </Link>,
          <Link
            key="cycles"
            to="/$workspace/team/$teamKey/cycles"
            params={{ workspace: workspace.slug, teamKey: team.key }}
          >
            Cycles
          </Link>,
        ]}
        title={cycleName(cycle)}
        description={cycleRange(cycle)}
      >
        {open && <CreateAction label="New issue" onClick={() => create()} />}
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <p className="px-4 pt-3 text-sm text-muted-foreground md:hidden">{cycleRange(cycle)}</p>
        <div className="grid gap-5 px-4 py-5 md:grid-cols-[14rem_1fr]">
          <div className="grid grid-cols-2 content-start gap-4">
            <Stat label="Scope">{cycle.scope}</Stat>
            <Stat label="Completed">{percentDone(cycle)}%</Stat>
            <Stat label="In Progress">{cycle.started}</Stat>
            <Stat label={countdown?.label ?? 'Days left'}>
              {countdown ? `${countdown.days}d` : '—'}
            </Stat>
          </div>
          <BurnUpChart cycle={cycle} />
        </div>
        <CycleIssues workspace={workspace} team={team} cycle={cycle} open={open} create={create} />
      </div>
    </div>
  );
}

function CycleIssues({
  workspace,
  team,
  cycle,
  open,
  create,
}: {
  workspace: Workspace;
  team: Team;
  cycle: Cycle;
  open: boolean;
  create: (statusId?: string) => void;
}) {
  const issues = useQuery(issuesQuery(workspace.id, { cycleId: cycle.id }));
  if (issues.isPending) return <Loading className="h-24" />;
  if (issues.isLoadingError)
    return <LoadError className="py-10" onRetry={() => void issues.refetch()} />;
  if (issues.data.length === 0)
    return (
      <Empty className="py-10">
        <EmptyHeader>
          <EmptyTitle>{open ? 'Nothing planned yet' : 'No issues were completed'}</EmptyTitle>
          <EmptyDescription>
            {open
              ? 'Add issues here or pick this cycle on an issue.'
              : 'No issue was completed in this cycle.'}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  return (
    <IssueList
      workspace={workspace}
      groups={statusGroups(team, issues.data, {
        collapse: ['canceled'],
        onCreate: open && create,
      })}
    />
  );
}
