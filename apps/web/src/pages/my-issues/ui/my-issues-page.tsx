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
import { groupsByCategory, issuesQuery, teamsQuery } from '@/entities/issue';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { openCreateIssue } from '@/features/create-issue';
import { IssueList } from '@/widgets/issue-list';
import { CreateAction, PageHeader, PageTab } from '@/widgets/page-header';
import { useDocumentTitle } from '@/shared/lib';
import { Loading, LoadError } from '@/shared/ui';

const tabs = [
  { value: 'assigned', label: 'Assigned' },
  { value: 'created', label: 'Created' },
] as const;

type Tab = (typeof tabs)[number]['value'];

export function MyIssuesPage({ workspace, viewer }: { workspace: Workspace; viewer: Viewer }) {
  useDocumentTitle('My issues', workspace.name);
  const [tab, setTab] = useState<Tab>('assigned');

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="My issues"
        tabs={tabs.map(({ value, label }) => (
          <PageTab key={value} active={tab === value} onClick={() => setTab(value)}>
            {label}
          </PageTab>
        ))}
      >
        <CreateAction label="New issue" onClick={() => openCreateIssue()} />
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <MyIssues workspace={workspace} viewer={viewer} tab={tab} />
      </div>
    </div>
  );
}

function MyIssues({ workspace, viewer, tab }: { workspace: Workspace; viewer: Viewer; tab: Tab }) {
  const issues = useQuery(
    issuesQuery(
      workspace.id,
      tab === 'assigned' ? { assigneeId: viewer.id } : { creatorId: viewer.id },
    ),
  );
  const { data: teams = [] } = useQuery(teamsQuery(workspace.id));

  if (issues.isPending) return <Loading />;
  if (issues.isLoadingError) return <LoadError onRetry={() => void issues.refetch()} />;
  if (issues.data.length === 0)
    return (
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
    );
  return <IssueList workspace={workspace} groups={groupsByCategory(teams, issues.data)} />;
}
