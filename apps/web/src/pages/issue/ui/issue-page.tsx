import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { EllipsisIcon, HashIcon, LinkIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import { ConfirmDialog } from '@opencompany/ui/components/confirm-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@opencompany/ui/components/dropdown-menu';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@opencompany/ui/components/empty';
import { Spinner } from '@opencompany/ui/components/spinner';
import { channelQuery } from '@/entities/channel';
import {
  issueLink,
  issueQuery,
  issuesQuery,
  StatusIcon,
  teamsQuery,
  type Issue,
  type Team,
} from '@/entities/issue';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { useBotActions } from '@/features/bot-ui';
import { openCreateIssue } from '@/features/create-issue';
import { errorMessage, orpc } from '@/shared/api';
import { copyText, useDocumentTitle } from '@/shared/lib';
import { DropdownMenuActions, menuActions } from '@/shared/ui';
import { Conversation } from '@/widgets/conversation';
import { PageHeader } from '@/widgets/page-header';
import { useIssueActivity } from './issue-activity.tsx';
import { IssueDescription } from './issue-description.tsx';
import { IssueProperties } from './issue-properties.tsx';
import { IssueTitle } from './issue-title.tsx';
import { FavoriteButton } from '@/features/favorite';

export function IssuePage({
  workspace,
  viewer,
  identifier,
  threadId,
  messageId,
}: {
  workspace: Workspace;
  viewer: Viewer;
  identifier: string;
  threadId: string | undefined;
  messageId: string | undefined;
}) {
  const navigate = useNavigate();
  const issue = useQuery(issueQuery(workspace.id, identifier));
  const { data: teams } = useQuery(teamsQuery(workspace.id));
  const channel = useQuery({
    ...channelQuery(issue.data?.channelId ?? ''),
    enabled: Boolean(issue.data),
  });
  const team = teams?.find(({ id }) => id === issue.data?.teamId);
  const activity = useIssueActivity(issue.data, team, workspace);
  useDocumentTitle(
    issue.data ? `${issue.data.identifier} ${issue.data.title}` : identifier,
    workspace.name,
  );

  if (issue.isError)
    return (
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyTitle>Issue not found</EmptyTitle>
          <EmptyDescription>{identifier} may have been deleted.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  if (!issue.data || !team || !channel.data)
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );

  const current = issue.data;
  return (
    <Conversation
      key={current.id}
      workspace={workspace}
      viewer={viewer}
      channel={channel.data}
      header={<IssueHeader issue={current} team={team} workspace={workspace} viewer={viewer} />}
      intro={
        <div className="grid gap-4 px-4 pt-6 pb-4 md:px-8">
          <ParentLink issue={current} workspace={workspace} />
          <IssueTitle key={current.id} issue={current} />
          <IssueDescription issue={current} workspace={workspace} viewer={viewer} />
          <div className="rounded-lg border p-2 md:hidden">
            <IssueProperties issue={current} team={team} workspace={workspace} />
          </div>
          <SubIssues issue={current} team={team} workspace={workspace} />
          <h2 className="border-t pt-4 text-sm font-medium">Activity</h2>
        </div>
      }
      layout="comments"
      activity={activity}
      placeholder="Leave a comment…"
      canPost={!channel.data.archivedAt}
      threadId={threadId}
      focusMessageId={messageId}
      onOpenThread={(id) =>
        void navigate({
          to: '/$workspace/issue/$identifier',
          params: { workspace: workspace.slug, identifier: current.identifier },
          search: id ? { thread: id } : {},
        })
      }
      aside={
        <aside className="hidden w-72 shrink-0 overflow-y-auto border-l p-3 md:block">
          <IssueProperties issue={current} team={team} workspace={workspace} />
        </aside>
      }
    />
  );
}

function IssueHeader({
  issue,
  team,
  workspace,
  viewer,
}: {
  issue: Issue;
  team: Team;
  workspace: Workspace;
  viewer: Viewer;
}) {
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const remove = useMutation(
    orpc.issues.delete.mutationOptions({
      onSuccess: () =>
        void navigate({
          to: '/$workspace/team/$teamKey',
          params: { workspace: workspace.slug, teamKey: team.key },
        }),
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );
  const botActions = useBotActions(workspace.id, 'issue_action', { issueId: issue.id });
  const actions = menuActions(
    {
      label: 'Copy link',
      icon: LinkIcon,
      onSelect: () => void copyText(issueLink(workspace.slug, issue.identifier), 'Link copied'),
    },
    {
      label: 'Copy identifier',
      icon: HashIcon,
      onSelect: () => void copyText(issue.identifier, 'Identifier copied'),
    },
    ...botActions,
    (issue.creatorId === viewer.id || workspace.role !== 'member') && {
      label: 'Delete issue',
      icon: Trash2Icon,
      destructive: true,
      onSelect: () => setDeleting(true),
    },
  );
  return (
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
          {issue.identifier}
        </span>
      }
    >
      <FavoriteButton workspaceId={workspace.id} target={{ issueId: issue.id }} />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button size="icon-sm" variant="ghost" aria-label="Issue options" />}
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuActions actions={actions} />
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${issue.identifier}?`}
        description="The issue and its comments are removed for everyone. Sub-issues are kept."
        confirm="Delete"
        onConfirm={() => remove.mutate({ issueId: issue.id })}
      />
    </PageHeader>
  );
}

function ParentLink({ issue, workspace }: { issue: Issue; workspace: Workspace }) {
  const parent = useQuery({
    ...orpc.issues.get.queryOptions({ input: { issueId: issue.parentId ?? '' } }),
    enabled: Boolean(issue.parentId),
  });
  if (!issue.parentId || !parent.data) return null;
  return (
    <Link
      to="/$workspace/issue/$identifier"
      params={{ workspace: workspace.slug, identifier: parent.data.identifier }}
      className="w-fit text-sm text-muted-foreground hover:text-foreground"
    >
      Sub-issue of {parent.data.identifier} {parent.data.title}
    </Link>
  );
}

function SubIssues({ issue, team, workspace }: { issue: Issue; team: Team; workspace: Workspace }) {
  const { data: children = [] } = useQuery({
    ...issuesQuery(workspace.id, { parentId: issue.id }),
    enabled: issue.subIssueCount > 0,
  });
  const statuses = new Map(team.statuses.map((status) => [status.id, status]));
  return (
    <section className="grid gap-1">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium">
          Sub-issues{' '}
          {issue.subIssueCount > 0 && (
            <span className="text-muted-foreground">{issue.subIssueCount}</span>
          )}
        </h2>
        <Button
          size="xs"
          variant="ghost"
          onClick={() => openCreateIssue({ teamId: issue.teamId, parentId: issue.id })}
        >
          <PlusIcon /> Add sub-issue
        </Button>
      </div>
      {children.map((child) => {
        const status = statuses.get(child.statusId);
        return (
          <Link
            key={child.id}
            to="/$workspace/issue/$identifier"
            params={{ workspace: workspace.slug, identifier: child.identifier }}
            className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted/40"
          >
            {status && <StatusIcon status={status} />}
            <span className="font-mono text-xs text-muted-foreground">{child.identifier}</span>
            <span className="truncate">{child.title}</span>
          </Link>
        );
      })}
    </section>
  );
}
