import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import {
  cycleName,
  cycleRange,
  cyclesQuery,
  lastDayOf,
  percentDone,
  phaseOf,
  type Cycle,
} from '@/entities/cycle';
import { issuesQuery, statusGroups, useTeam, type Team } from '@/entities/issue';
import type { Workspace } from '@/entities/workspace';
import { openCreateIssue } from '@/features/create-issue';
import { useDocumentTitle } from '@/shared/lib';
import { Loading, NotFound } from '@/shared/ui';
import { IssueList } from '@/widgets/issue-list';
import { CreateAction, PageHeader } from '@/widgets/page-header';
import { BurnUpChart } from './burn-up-chart.tsx';

export function CyclePage({
  workspace,
  teamKey,
  number,
}: {
  workspace: Workspace;
  teamKey: string;
  number: number;
}) {
  const { team, isPending } = useTeam(workspace.id, teamKey);
  const cycles = useQuery({ ...cyclesQuery(team?.id ?? ''), enabled: Boolean(team) });
  const cycle = cycles.data?.find((entry) => entry.number === number);
  useDocumentTitle(team && `${team.name} · Cycle ${number}`, workspace.name);

  if (isPending || cycles.isPending) return <Loading />;
  if (!team || !cycle)
    return (
      <NotFound title="Cycle not found">
        {teamKey} has no cycle {number}.
      </NotFound>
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

function daysLeft(cycle: Cycle) {
  const end = lastDayOf(cycle);
  end.setDate(end.getDate() + 1);
  return Math.max(0, Math.ceil((end.getTime() - Date.now()) / 86_400_000));
}

function CycleView({ workspace, team, cycle }: { workspace: Workspace; team: Team; cycle: Cycle }) {
  const phase = phaseOf(cycle);
  const { data: issues = [] } = useQuery(issuesQuery(workspace.id, { cycleId: cycle.id }));
  const open = phase !== 'past';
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
        <div className="grid gap-5 px-4 py-5 md:grid-cols-[14rem_1fr] md:px-8">
          <div className="grid grid-cols-2 content-start gap-4">
            <Stat label="Scope">{cycle.scope}</Stat>
            <Stat label="Completed">{percentDone(cycle)}%</Stat>
            <Stat label="In progress">{cycle.started}</Stat>
            <Stat label={phase === 'upcoming' ? 'Starts in' : 'Days left'}>
              {phase === 'past' ? '—' : `${daysLeft(cycle)}d`}
            </Stat>
          </div>
          <BurnUpChart cycle={cycle} />
        </div>
        {issues.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground md:px-8">
            {open
              ? 'Nothing planned yet. Add issues here or pick this cycle on an issue.'
              : 'No issues were completed in this cycle.'}
          </p>
        ) : (
          <IssueList
            workspace={workspace}
            groups={statusGroups(team, issues, {
              collapse: ['canceled'],
              onCreate: open && create,
            })}
          />
        )}
      </div>
    </div>
  );
}
