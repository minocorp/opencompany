import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { HashIcon, LinkIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@opencompany/ui/lib/utils';
import { Button } from '@opencompany/ui/components/button';
import { ConfirmDialog } from '@opencompany/ui/components/confirm-dialog';
import { channelQuery } from '@/entities/channel';
import {
  issueLink,
  issueQuery,
  issuesQuery,
  StatusIcon,
  statusOf,
  teamsQuery,
  useUpdateIssue,
  type Issue,
  type Team,
} from '@/entities/issue';
import type { Viewer } from '@/entities/session';
import { canManage, type Workspace } from '@/entities/workspace';
import { useBotActions } from '@/features/bot-ui';
import { openCreateIssue } from '@/features/create-issue';
import { orpc, toastError } from '@/shared/api';
import { copyText, useDocumentTitle } from '@/shared/lib';
import {
  ActionsMenu,
  EditableTitle,
  Loading,
  LoadError,
  menuActions,
  NotFound,
  objectBody,
  PropertiesPanel,
  Section,
  SectionHeading,
} from '@/shared/ui';
import { Conversation } from '@/widgets/conversation';
import { PageHeader } from '@/widgets/page-header';
import { useIssueActivity } from './issue-activity.tsx';
import { IssueDescription } from './issue-description.tsx';
import { IssueProperties } from './issue-properties.tsx';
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
  const update = useUpdateIssue();
  const teams = useQuery(teamsQuery(workspace.id));
  const channel = useQuery({
    ...channelQuery(issue.data?.channelId ?? ''),
    enabled: Boolean(issue.data),
  });
  const team = teams.data?.find(({ id }) => id === issue.data?.teamId);
  const activity = useIssueActivity(issue.data, teams.data, workspace);
  useDocumentTitle(
    issue.data ? `${issue.data.identifier} ${issue.data.title}` : identifier,
    workspace.name,
  );

  if (issue.isError)
    return <NotFound title="Issue not found">{identifier} may have been deleted.</NotFound>;
  if (teams.isLoadingError || channel.isLoadingError)
    return (
      <LoadError
        onRetry={() => {
          void teams.refetch();
          void channel.refetch();
        }}
      />
    );
  if (!issue.data || !teams.data || !team || !channel.data) return <Loading />;

  const current = issue.data;
  return (
    <Conversation
      key={current.id}
      workspace={workspace}
      viewer={viewer}
      channel={channel.data}
      header={<IssueHeader issue={current} team={team} workspace={workspace} viewer={viewer} />}
      intro={
        <div className={cn('px-4', objectBody, 'pb-3')}>
          <div className="grid gap-3">
            <ParentLink issue={current} workspace={workspace} />
            <EditableTitle
              key={current.id}
              value={current.title}
              label="Issue title"
              maxLength={255}
              onSave={(title) => update(current, { title })}
            />
            <IssueDescription issue={current} workspace={workspace} viewer={viewer} />
          </div>
          <div className="md:hidden">
            <IssueProperties issue={current} team={team} workspace={workspace} />
          </div>
          <SubIssues issue={current} teams={teams.data} workspace={workspace} />
          <SectionHeading>Activity</SectionHeading>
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
        <PropertiesPanel>
          <IssueProperties issue={current} team={team} workspace={workspace} />
        </PropertiesPanel>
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
      onError: toastError,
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
    canManage(workspace, issue.creatorId, viewer.id) && {
      label: 'Delete issue',
      icon: Trash2Icon,
      destructive: true,
      onSelect: () => setDeleting(true),
    },
  );
  return (
    <PageHeader
      parents={[
        <Link
          key="team"
          to="/$workspace/team/$teamKey"
          params={{ workspace: workspace.slug, teamKey: team.key }}
        >
          {team.name}
        </Link>,
      ]}
      title={issue.identifier}
    >
      <FavoriteButton workspaceId={workspace.id} target={{ issueId: issue.id }} />
      <ActionsMenu label="Issue options" className="min-w-44" actions={actions} />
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

function SubIssues({
  issue,
  teams,
  workspace,
}: {
  issue: Issue;
  teams: Team[];
  workspace: Workspace;
}) {
  const { data: children = [] } = useQuery({
    ...issuesQuery(workspace.id, { parentId: issue.id }),
    enabled: issue.subIssueCount > 0,
  });
  const add = (
    <Button
      className={cn(issue.subIssueCount > 0 ? '-mr-2' : '-ml-2 text-muted-foreground')}
      size="xs"
      variant="ghost"
      onClick={() => openCreateIssue({ teamId: issue.teamId, parentId: issue.id })}
    >
      <PlusIcon /> Add sub-issue
    </Button>
  );
  if (issue.subIssueCount === 0) return <div>{add}</div>;
  return (
    <Section title="Sub-issues" count={issue.subIssueCount} action={add}>
      <div className="-mx-2 grid">
        {children.map((child) => {
          const status = statusOf(teams, child);
          return (
            <Link
              key={child.id}
              to="/$workspace/issue/$identifier"
              params={{ workspace: workspace.slug, identifier: child.identifier }}
              className="flex h-8 items-center gap-2 rounded-md px-2 text-sm hover:bg-muted/60"
            >
              {status && <StatusIcon status={status} />}
              <span className="w-14 shrink-0 text-xs text-muted-foreground tabular-nums">
                {child.identifier}
              </span>
              <span className="truncate">{child.title}</span>
            </Link>
          );
        })}
      </div>
    </Section>
  );
}
