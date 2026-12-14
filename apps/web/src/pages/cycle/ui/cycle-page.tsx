import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { PlusIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@opencompany/ui/components/empty';
import { Spinner } from '@opencompany/ui/components/spinner';
import {
  cycleName,
  cycleRange,
  cyclesQuery,
  lastDayOf,
  percentDone,
  phaseOf,
  type Cycle,
} from '@/entities/cycle';
import { issuesQuery, StatusIcon, teamsQuery, type Team } from '@/entities/issue';
import type { Workspace } from '@/entities/workspace';
import { openCreateIssue } from '@/features/create-issue';
import { useDocumentTitle } from '@/shared/lib';
import { IssueList } from '@/widgets/issue-list';
import { PageHeader } from '@/widgets/page-header';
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
  const teams = useQuery(teamsQuery(workspace.id));
  const team = teams.data?.find(({ key }) => key === teamKey);
  const cycles = useQuery({ ...cyclesQuery(team?.id ?? ''), enabled: Boolean(team) });
  const cycle = cycles.data?.find((entry) => entry.number === number);
  useDocumentTitle(team && `${team.name} · Cycle ${number}`, workspace.name);

  if (teams.isPending || cycles.isPending)
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  if (!team || !cycle)
    return (
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyTitle>Cycle not found</EmptyTitle>
          <EmptyDescription>
            {teamKey} has no cycle {number}.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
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
        title={
          <span className="flex items-center gap-1.5">
            <Link
              to="/$workspace/team/$teamKey"
              params={{ workspace: workspace.slug, teamKey: team.key }}
              className="text-muted-foreground hover:text-foreground"
            >
              {team.name}
            </Link>
            <span className="text-muted-foreground">›</span>
            <Link
              to="/$workspace/team/$teamKey/cycles"
              params={{ workspace: workspace.slug, teamKey: team.key }}
              className="text-muted-foreground hover:text-foreground"
            >
              Cycles
            </Link>
            <span className="text-muted-foreground">›</span>
            {cycleName(cycle)}
          </span>
        }
        description={cycleRange(cycle)}
      >
        {open && (
          <Button size="sm" variant="outline" onClick={() => create()}>
            <PlusIcon /> New issue
          </Button>
        )}
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid gap-5 border-b px-4 py-5 md:grid-cols-[14rem_1fr] md:px-8">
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
            groups={team.statuses.map((status) => ({
              key: status.id,
              title: status.name,
              icon: <StatusIcon status={status} />,
              issues: issues.filter((issue) => issue.statusId === status.id),
              ...(open && { onCreate: () => create(status.id) }),
              collapsed: status.category === 'canceled',
            }))}
          />
        )}
      </div>
    </div>
  );
}
