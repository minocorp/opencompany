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
import { Spinner } from '@opencompany/ui/components/spinner';
import {
  issuesQuery,
  labelsQuery,
  priorities,
  priorityLabel,
  PriorityIcon,
  StatusIcon,
  teamsQuery,
} from '@/entities/issue';
import { MemberPicker } from '@/entities/member';
import type { Workspace } from '@/entities/workspace';
import { openCreateIssue } from '@/features/create-issue';
import { OptionPicker } from '@/shared/ui';
import { IssueList } from '@/widgets/issue-list';
import { CreateAction, PageHeader, PageTab, ViewBar } from '@/widgets/page-header';
import { storedView, storeView } from '../model/view.ts';
import { IssueBoard } from './issue-board.tsx';
import { useDocumentTitle } from '@/shared/lib';

type TeamView = {
  view?: 'board' | 'list' | undefined;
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
  const teams = useQuery(teamsQuery(workspace.id));
  const team = teams.data?.find(({ key }) => key === teamKey);
  useDocumentTitle(team?.name, workspace.name);
  const { data: labels = [] } = useQuery(labelsQuery(workspace.id));
  const issues = useQuery({
    ...issuesQuery(workspace.id, {
      teamId: team?.id,
      assigneeId: search.assignee,
      labelId: search.label,
      priority: search.priority,
    }),
    enabled: Boolean(team),
  });
  const labelsById = new Map(labels.map((label) => [label.id, label]));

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

  const view = search.view ?? storedView(team.id);
  const create = (statusId?: string) =>
    openCreateIssue({ teamId: team.id, ...(statusId && { statusId }) });
  const list = issues.data ?? [];
  const filtered = [search.assignee, search.label, search.priority].some(
    (value) => value !== undefined,
  );
  const label = labels.find(({ id }) => id === search.label);

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={team.name}
        tabs={
          <>
            <PageTab active aria-current="page">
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
        <CreateAction label="New issue" onClick={() => create()} />
      </PageHeader>
      <ViewBar>
        <MemberPicker
          workspaceId={workspace.id}
          value={search.assignee ?? null}
          onChange={(assignee) => onSearchChange({ assignee: assignee ?? undefined })}
          emptyLabel="Any assignee"
          placeholder="Filter by assignee…"
        />
        <OptionPicker<string | null>
          placeholder="Filter by label…"
          trigger={
            <Button variant="ghost" size="sm" className="h-8 gap-2 px-2 font-normal">
              <TagIcon className="size-4 text-muted-foreground" />
              <span className={label ? '' : 'text-muted-foreground'}>
                {label?.name ?? 'Any label'}
              </span>
            </Button>
          }
          options={[
            { value: null, label: 'Any label' },
            ...labels.map(({ id, name }) => ({ value: id, label: name })),
          ]}
          selected={(labelId) => labelId === (search.label ?? null)}
          onSelect={(labelId) => onSearchChange({ label: labelId ?? undefined })}
        />
        <OptionPicker<number | null>
          placeholder="Filter by priority…"
          trigger={
            <Button variant="ghost" size="sm" className="h-8 gap-2 px-2 font-normal">
              {search.priority === undefined ? (
                <SignalIcon className="size-4 text-muted-foreground" />
              ) : (
                <PriorityIcon priority={search.priority} decorative />
              )}
              <span className={search.priority === undefined ? 'text-muted-foreground' : ''}>
                {search.priority === undefined ? 'Any priority' : priorityLabel(search.priority)}
              </span>
            </Button>
          }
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
        <div className="ml-auto flex gap-0.5">
          {(
            [
              { value: 'list', label: 'List', icon: ListIcon },
              { value: 'board', label: 'Board', icon: KanbanIcon },
            ] as const
          ).map(({ value, label: name, icon: Icon }) => (
            <Button
              key={value}
              size="icon"
              variant={view === value ? 'secondary' : 'ghost'}
              aria-label={name}
              title={name}
              aria-pressed={view === value}
              onClick={() => {
                storeView(team.id, value);
                onSearchChange({ view: value });
              }}
            >
              <Icon />
            </Button>
          ))}
        </div>
      </ViewBar>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {issues.isPending ? (
          <div className="flex h-full items-center justify-center">
            <Spinner />
          </div>
        ) : view === 'list' && list.length === 0 ? (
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
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    onSearchChange({ assignee: undefined, label: undefined, priority: undefined })
                  }
                >
                  Clear filters
                </Button>
              ) : (
                <Button size="sm" onClick={() => create()}>
                  <PlusIcon /> New issue
                </Button>
              )}
            </EmptyContent>
          </Empty>
        ) : view === 'board' ? (
          <IssueBoard
            team={team}
            issues={list}
            labels={labelsById}
            workspace={workspace}
            onCreate={create}
          />
        ) : (
          <IssueList
            workspace={workspace}
            groups={team.statuses.map((status) => ({
              key: status.id,
              title: status.name,
              icon: <StatusIcon status={status} />,
              issues: list.filter((issue) => issue.statusId === status.id),
              onCreate: () => create(status.id),
              collapsed: status.category === 'completed' || status.category === 'canceled',
            }))}
          />
        )}
      </div>
    </div>
  );
}
