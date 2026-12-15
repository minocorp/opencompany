import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { RefreshCwIcon, Settings2Icon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@opencompany/ui/components/empty';
import { Spinner } from '@opencompany/ui/components/spinner';
import {
  CycleIcon,
  cycleName,
  cycleRange,
  cyclesQuery,
  percentDone,
  phaseOf,
  type Cycle,
  type CyclePhase,
} from '@/entities/cycle';
import { teamsQuery, type Team } from '@/entities/issue';
import type { Workspace } from '@/entities/workspace';
import { CycleSettingsDialog } from './cycle-settings-dialog.tsx';
import { useDocumentTitle } from '@/shared/lib';
import { PageHeader } from '@/widgets/page-header';

const sections: { phase: CyclePhase; title: string }[] = [
  { phase: 'current', title: 'Current' },
  { phase: 'upcoming', title: 'Upcoming' },
  { phase: 'past', title: 'Past' },
];

export function CyclesPage({ workspace, teamKey }: { workspace: Workspace; teamKey: string }) {
  const teams = useQuery(teamsQuery(workspace.id));
  const team = teams.data?.find(({ key }) => key === teamKey);
  useDocumentTitle(team && `${team.name} cycles`, workspace.name);
  const [configuring, setConfiguring] = useState(false);
  const cycles = useQuery({ ...cyclesQuery(team?.id ?? ''), enabled: Boolean(team) });

  if (teams.isPending)
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  if (!team)
    return (
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyTitle>Team not found</EmptyTitle>
          <EmptyDescription>There is no team with the key {teamKey}.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );

  const list = cycles.data ?? [];
  const byPhase = Map.groupBy(list, (cycle) => phaseOf(cycle));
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
            Cycles
          </span>
        }
      >
        <Button size="sm" variant="ghost" onClick={() => setConfiguring(true)}>
          <Settings2Icon /> Settings
        </Button>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {cycles.isPending ? (
          <div className="flex h-full items-center justify-center">
            <Spinner />
          </div>
        ) : list.length === 0 ? (
          <Empty className="h-full">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <RefreshCwIcon />
              </EmptyMedia>
              <EmptyTitle>Cycles are off</EmptyTitle>
              <EmptyDescription>
                Plan {team.name} work in fixed stretches of one to eight weeks.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button size="sm" onClick={() => setConfiguring(true)}>
                Turn on cycles
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          sections.map(({ phase, title }) => {
            const entries = byPhase.get(phase) ?? [];
            if (entries.length === 0) return null;
            const ordered = phase === 'past' ? entries.toReversed() : entries;
            return (
              <section key={phase} aria-label={title}>
                <h2 className="sticky top-0 z-10 flex h-9 items-center bg-background/95 px-4 text-xs font-medium text-muted-foreground backdrop-blur">
                  {title}
                </h2>
                {ordered.map((cycle) => (
                  <CycleRow key={cycle.id} cycle={cycle} team={team} workspace={workspace} />
                ))}
              </section>
            );
          })
        )}
      </div>
      <CycleSettingsDialog team={team} open={configuring} onOpenChange={setConfiguring} />
    </div>
  );
}

function CycleRow({ cycle, team, workspace }: { cycle: Cycle; team: Team; workspace: Workspace }) {
  const phase = phaseOf(cycle);
  const percent = percentDone(cycle);
  return (
    <Link
      to="/$workspace/team/$teamKey/cycle/$number"
      params={{ workspace: workspace.slug, teamKey: team.key, number: String(cycle.number) }}
      className="flex h-12 items-center gap-3 px-4 text-sm hover:bg-muted/60"
    >
      <CycleIcon phase={phase} progress={percent / 100} />
      <span className="w-20 font-medium">{cycleName(cycle)}</span>
      <span className="min-w-0 flex-1 truncate text-muted-foreground">{cycleRange(cycle)}</span>
      <span className="hidden w-40 items-center gap-2 sm:flex">
        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
          <span className="block h-full bg-primary" style={{ width: `${percent}%` }} />
        </span>
        <span className="w-9 text-right text-xs text-muted-foreground tabular-nums">
          {percent}%
        </span>
      </span>
      <span className="w-20 text-right text-xs text-muted-foreground tabular-nums">
        {cycle.completed}/{cycle.scope} done
      </span>
    </Link>
  );
}
