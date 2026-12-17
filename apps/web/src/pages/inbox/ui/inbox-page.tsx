import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { CheckCheckIcon, InboxIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@opencompany/ui/components/empty';
import { cn } from '@opencompany/ui/lib/utils';
import { ChannelPlace, useOpenChannel } from '@/entities/channel';
import { DocumentIcon, documentTitle, useDocumentPlace } from '@/entities/document';
import { inboxQuery, type InboxItem } from '@/entities/inbox';
import { MemberAvatar, nameLookup, unknownPerson, UserAvatar, useMembers } from '@/entities/member';
import { messageSearch } from '@/entities/message';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { orpc, toastError } from '@/shared/api';
import { formatRelative, useDocumentTitle } from '@/shared/lib';
import { Loading, LoadError } from '@/shared/ui';
import { MessagePreview } from '@/widgets/message-preview';
import { PageHeader, PageTab } from '@/widgets/page-header';

const messageReasons = {
  mention: 'mentioned you',
  reply: 'replied in a thread',
  comment: 'commented',
} as const;

function SubjectRow({
  actor,
  unread,
  createdAt,
  onOpen,
  children,
}: {
  actor: ReactNode;
  unread: boolean;
  createdAt: Date;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <article
      className={cn(
        'relative',
        unread &&
          'before:absolute before:top-1/2 before:left-1.5 before:size-1.5 before:-translate-y-1/2 before:rounded-full before:bg-info',
      )}
    >
      <button
        type="button"
        className="flex min-h-9 w-full items-center gap-3 px-4 py-1.5 text-left text-sm hover:bg-muted"
        onClick={onOpen}
      >
        {unread && <span className="sr-only">Unread. </span>}
        {actor}
        <span className="min-w-0 flex-1 truncate">{children}</span>
        <time dateTime={createdAt.toISOString()} className="shrink-0 text-xs text-muted-foreground">
          {formatRelative(createdAt)}
        </time>
      </button>
    </article>
  );
}

export function InboxPage({ workspace, viewer }: { workspace: Workspace; viewer: Viewer }) {
  useDocumentTitle('Inbox', workspace.name);
  const [status, setStatus] = useState<'unread' | 'all'>('unread');
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const openChannel = useOpenChannel(workspace.slug);
  const members = useMembers(workspace.id);
  const documentPlace = useDocumentPlace(workspace.id);
  const {
    data: items = [],
    isPending,
    isPlaceholderData,
    isLoadingError,
    refetch,
  } = useQuery({ ...inboxQuery(workspace.id, status), placeholderData: keepPreviousData });
  const markRead = useMutation(
    orpc.inbox.markRead.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.inbox.key() }),
      onError: toastError,
    }),
  );
  const nameOf = nameLookup(members.byId);

  const actorName = (item: InboxItem) => (
    <span className="font-medium">{item.actorId ? nameOf(item.actorId) : unknownPerson}</span>
  );
  const actorAvatar = (item: InboxItem) => {
    const actor = item.actorId ? members.byId.get(item.actorId) : undefined;
    return actor ? (
      <MemberAvatar member={actor} size="xs" />
    ) : (
      <UserAvatar name="?" kind="human" size="xs" />
    );
  };

  async function open(item: InboxItem) {
    if (!item.readAt) markRead.mutate({ workspaceId: workspace.id, notificationIds: [item.id] });
    if (item.message) await openChannel(item.message.channelId, messageSearch(item.message));
    else if (item.issue)
      await navigate({
        to: '/$workspace/issue/$identifier',
        params: { workspace: workspace.slug, identifier: item.issue.identifier },
      });
    else if (item.document)
      await navigate({
        to: '/$workspace/doc/$documentId',
        params: { workspace: workspace.slug, documentId: item.document.id },
      });
  }

  function render(item: InboxItem) {
    const unread = !item.readAt;
    if (item.message && item.reason in messageReasons)
      return (
        <MessagePreview
          key={item.id}
          message={item.message}
          members={members.byId}
          unread={unread}
          onOpen={() => void open(item)}
          place={
            <>
              {actorName(item)} {messageReasons[item.reason as keyof typeof messageReasons]} in{' '}
              <ChannelPlace
                channelId={item.message.channelId}
                workspaceId={workspace.id}
                viewerId={viewer.id}
                nameOf={nameOf}
                attachedPlace={documentPlace}
              />
            </>
          }
        />
      );
    if (item.issue)
      return (
        <SubjectRow
          key={item.id}
          actor={actorAvatar(item)}
          unread={unread}
          createdAt={item.createdAt}
          onOpen={() => void open(item)}
        >
          {actorName(item)} assigned you{' '}
          <span className="text-muted-foreground">{item.issue.identifier}</span>{' '}
          <span className="font-medium">{item.issue.title}</span>
        </SubjectRow>
      );
    if (item.document)
      return (
        <SubjectRow
          key={item.id}
          actor={actorAvatar(item)}
          unread={unread}
          createdAt={item.createdAt}
          onOpen={() => void open(item)}
        >
          {actorName(item)} mentioned you in{' '}
          <span className="inline-flex items-center gap-1 align-bottom font-medium">
            <DocumentIcon document={item.document} />
            {documentTitle(item.document)}
          </span>
        </SubjectRow>
      );
    return null;
  }

  const rows = items.flatMap((item) => render(item) ?? []);
  const hasUnread = rows.length > 0 && items.some((item) => !item.readAt);

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Inbox"
        tabs={(['unread', 'all'] as const).map((value) => (
          <PageTab key={value} active={status === value} onClick={() => setStatus(value)}>
            {value === 'unread' ? 'Unread' : 'All'}
          </PageTab>
        ))}
      >
        <Button
          size="sm"
          variant="ghost"
          disabled={!hasUnread}
          onClick={() => markRead.mutate({ workspaceId: workspace.id })}
        >
          <CheckCheckIcon /> Mark all read
        </Button>
      </PageHeader>
      <div
        className={cn(
          'flex flex-1 flex-col overflow-y-auto py-2',
          isPlaceholderData && 'opacity-60 transition-opacity',
        )}
      >
        {isPending && <Loading />}
        {isLoadingError && <LoadError onRetry={() => void refetch()} />}
        {!isPending && !isLoadingError && rows.length === 0 && (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <InboxIcon />
              </EmptyMedia>
              <EmptyTitle>
                {status === 'unread' ? 'You’re all caught up' : 'Nothing here yet'}
              </EmptyTitle>
              <EmptyDescription>
                Mentions, thread replies, comments, assigned issues and page mentions show up here.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
        {rows}
      </div>
    </div>
  );
}
