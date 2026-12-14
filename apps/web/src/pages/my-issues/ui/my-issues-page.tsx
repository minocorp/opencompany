import { useQuery } from '@tanstack/react-query';
import { CircleCheckIcon, PlusIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  Empty,
  EmptyDescription,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@opencompany/ui/components/empty';
import { Spinner } from '@opencompany/ui/components/spinner';
import { issuesQuery, StatusIcon, teamsQuery, type StatusCategory } from '@/entities/issue';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { openCreateIssue } from '@/features/create-issue';
import { IssueList } from '@/widgets/issue-list';
import { PageHeader } from '@/widgets/page-header';
import { useDocumentTitle } from '@/shared/lib';

const categories: { category: StatusCategory; title: string; color: string }[] = [
  { category: 'started', title: 'In progress', color: '#eab308' },
  { category: 'unstarted', title: 'Todo', color: '#a1a1aa' },
  { category: 'backlog', title: 'Backlog', color: '#a1a1aa' },
  { category: 'completed', title: 'Done', color: '#22c55e' },
  { category: 'canceled', title: 'Canceled', color: '#71717a' },
];

const tabs = [
  { value: 'assigned', label: 'Assigned' },
  { value: 'created', label: 'Created' },
] as const;

export function MyIssuesPage({ workspace, viewer }: { workspace: Workspace; viewer: Viewer }) {
  useDocumentTitle('My issues', workspace.name);
  const [tab, setTab] = useState<(typeof tabs)[number]['value']>('assigned');
  const filters = tab === 'assigned' ? { assigneeId: viewer.id } : { creatorId: viewer.id };
  const { data: issues = [], isPending } = useQuery(issuesQuery(workspace.id, filters));
  const { data: teams = [] } = useQuery(teamsQuery(workspace.id));
  const categoryOf = new Map(
    teams.flatMap((team) => team.statuses.map((status) => [status.id, status.category] as const)),
  );

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="My issues">
        <div className="flex gap-1">
          {tabs.map(({ value, label }) => (
            <Button
              key={value}
              size="sm"
              variant={tab === value ? 'secondary' : 'ghost'}
              aria-pressed={tab === value}
              onClick={() => setTab(value)}
            >
              {label}
            </Button>
          ))}
          <Button size="sm" variant="outline" onClick={() => openCreateIssue()}>
            New issue
          </Button>
        </div>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {isPending ? (
          <div className="flex h-full items-center justify-center">
            <Spinner />
          </div>
        ) : issues.length === 0 ? (
          <Empty className="h-full">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CircleCheckIcon />
              </EmptyMedia>
              <EmptyTitle>
                {tab === 'assigned' ? 'Nothing assigned to you' : 'You haven’t created issues yet'}
              </EmptyTitle>
              <EmptyDescription>
                {tab === 'assigned'
                  ? 'Issues assigned to you show up here.'
                  : 'Issues you create show up here.'}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button size="sm" onClick={() => openCreateIssue()}>
                <PlusIcon /> New issue
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <IssueList
            workspace={workspace}
            groups={categories.map(({ category, title, color }) => ({
              key: category,
              title,
              icon: <StatusIcon status={{ category, color }} />,
              issues: issues.filter((issue) => categoryOf.get(issue.statusId) === category),
              collapsed: category === 'completed' || category === 'canceled',
            }))}
          />
        )}
      </div>
    </div>
  );
}
