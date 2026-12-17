import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  CircleDashedIcon,
  KanbanIcon,
  ListIcon,
  PlusIcon,
  SignalIcon,
  TagIcon,
} from 'lucide-react';
import { Button } from '@opencompany/ui/components/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@opencompany/ui/components/empty';
import { ToggleGroup, ToggleGroupItem } from '@opencompany/ui/components/toggle-group';
import {
  issuesQuery,
  labelsQuery,
  priorities,
  priorityLabel,
  PriorityIcon,
  statusGroups,
  useTeam,
  type Team,
} from '@/entities/issue';
import { MemberPicker } from '@/entities/member';
import type { Workspace } from '@/entities/workspace';
import { openCreateIssue, useIssueDefaults } from '@/features/create-issue';
import { useDocumentTitle } from '@/shared/lib';
import { Loading, LoadError, OptionPicker } from '@/shared/ui';
import { IssueList } from '@/widgets/issue-list';
import { CreateAction, PageHeader, PageStatus, PageTab, ViewBar } from '@/widgets/page-header';
import { storedView, storeView, type BoardView } from '../model/view.ts';
import { IssueBoard } from './issue-board.tsx';

type TeamView = {
  view?: BoardView | undefined;
  assignee?: string | undefined;
  label?: string | undefined;
  priority?: number | undefined;
};

export function TeamPage({
  workspace,
  teamKey,
  search,
  onSearchChange,
}: {
  workspace: Workspace;
  teamKey: string;
  search: TeamView;
  onSearchChange: (changes: TeamView) => void;
}) {
  const { team, query } = useTeam(workspace.id, teamKey);
  useDocumentTitle(team?.name, workspace.name);
  useIssueDefaults({ teamId: team?.id });
  const { data: labels = [] } = useQuery(labelsQuery(workspace.id));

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

  const view = search.view ?? storedView(team.id);
  const label = labels.find(({ id }) => id === search.label);
  const changeView = (next: BoardView) => {
    storeView(team.id, next);
    onSearchChange({ view: next });
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={team.name}
        tabs={
          <>
            <PageTab
              active
              render={
                <Link
                  to="/$workspace/team/$teamKey"
                  params={{ workspace: workspace.slug, teamKey: team.key }}
                />
              }
            >
              Issues
            </PageTab>
            <PageTab
              active={false}
              render={
                <Link
                  to="/$workspace/team/$teamKey/cycles"
                  params={{ workspace: workspace.slug, teamKey: team.key }}
                />
              }
            >
              Cycles
            </PageTab>
          </>
        }
      >
        <CreateAction label="New issue" onClick={() => openCreateIssue({ teamId: team.id })} />
      </PageHeader>
      <ViewBar
        end={
          <ToggleGroup
            aria-label="View"
            value={[view]}
            onValueChange={([next]) => {
              if (next === 'list' || next === 'board') changeView(next);
            }}
          >
            <ToggleGroupItem value="list">
              <ListIcon /> List
            </ToggleGroupItem>
            <ToggleGroupItem value="board">
              <KanbanIcon /> Board
            </ToggleGroupItem>
          </ToggleGroup>
        }
      >
        <MemberPicker
          workspaceId={workspace.id}
          value={search.assignee ?? null}
          onChange={(assignee) => onSearchChange({ assignee: assignee ?? undefined })}
          emptyLabel="Any assignee"
          placeholder="Filter by assignee…"
        />
        <OptionPicker<string | null>
          placeholder="Filter by label…"
          trigger={{
            label: label?.name ?? 'Any label',
            icon: <TagIcon className="text-muted-foreground" />,
            muted: !label,
          }}
          options={[
            { value: null, label: 'Any label' },
            ...labels.map(({ id, name }) => ({ value: id, label: name })),
          ]}
          selected={(labelId) => labelId === (search.label ?? null)}
          onSelect={(labelId) => onSearchChange({ label: labelId ?? undefined })}
        />
        <OptionPicker<number | null>
          placeholder="Filter by priority…"
          trigger={{
            label: search.priority === undefined ? 'Any priority' : priorityLabel(search.priority),
            icon:
              search.priority === undefined ? (
                <SignalIcon className="text-muted-foreground" />
              ) : (
                <PriorityIcon priority={search.priority} decorative />
              ),
            muted: search.priority === undefined,
          }}
          options={[
            { value: null, label: 'Any priority' },
            ...priorities.map(({ value, label: name }) => ({
              value,
              label: name,
              icon: <PriorityIcon priority={value} decorative />,
            })),
          ]}
          selected={(priority) => priority === (search.priority ?? null)}
          onSelect={(priority) => onSearchChange({ priority: priority ?? undefined })}
        />
      </ViewBar>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <TeamIssues
          workspace={workspace}
          team={team}
          view={view}
          search={search}
          onClearFilters={() =>
            onSearchChange({ assignee: undefined, label: undefined, priority: undefined })
          }
        />
      </div>
    </div>
  );
}

function TeamIssues({
  workspace,
  team,
  view,
  search,
  onClearFilters,
}: {
  workspace: Workspace;
  team: Team;
  view: BoardView;
  search: TeamView;
  onClearFilters: () => void;
}) {
  const { data: labels = [] } = useQuery(labelsQuery(workspace.id));
  const issues = useQuery(
    issuesQuery(workspace.id, {
      teamId: team.id,
      assigneeId: search.assignee,
      labelId: search.label,
      priority: search.priority,
    }),
  );
  const create = (statusId?: string) =>
    openCreateIssue({ teamId: team.id, ...(statusId && { statusId }) });

  if (issues.isPending) return <Loading />;
  if (issues.isLoadingError) return <LoadError onRetry={() => void issues.refetch()} />;

  const list = issues.data ?? [];
  const filtered = [search.assignee, search.label, search.priority].some(
    (value) => value !== undefined,
  );
  if (view === 'list' && list.length === 0)
    return (
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CircleDashedIcon />
          </EmptyMedia>
          <EmptyTitle>{filtered ? 'No matching issues' : 'No issues yet'}</EmptyTitle>
          <EmptyDescription>
            {filtered
              ? 'Nothing in this team matches the filters.'
              : `Issues in ${team.name} show up here.`}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          {filtered ? (
            <Button size="sm" variant="outline" onClick={onClearFilters}>
              Clear filters
            </Button>
          ) : (
            <Button size="sm" onClick={() => create()}>
              <PlusIcon /> New issue
            </Button>
          )}
        </EmptyContent>
      </Empty>
    );
  if (view === 'board')
    return (
      <IssueBoard
        team={team}
        issues={list}
        labels={new Map(labels.map((label) => [label.id, label]))}
        workspace={workspace}
        onCreate={create}
      />
    );
  return (
    <IssueList
      workspace={workspace}
      groups={statusGroups(team, list, { collapse: ['completed', 'canceled'], onCreate: create })}
    />
  );
}
