import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@opencompany/ui/components/empty';
import { Spinner } from '@opencompany/ui/components/spinner';
import { cn } from '@opencompany/ui/lib/utils';
import { channelLabel, channelQuery } from '@/entities/channel';
import { useMembers } from '@/entities/member';
import { messagesQuery, type Message } from '@/entities/message';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { useToggleReaction } from '../model/reactions.ts';
import { errorMessage, orpc } from '@/shared/api';
import { buildRows } from '../lib/rows.ts';
import { useMarkRead } from '../model/mark-read.ts';
import { useOutgoing, useSendMessage } from '../model/send.ts';
import { useTypingNotice } from '../model/typing.ts';
import { useUploads } from '../model/uploads.ts';
import { ChannelHeader } from './channel-header.tsx';
import { Composer } from './composer.tsx';
import { MessageRow, type RowContext } from './message-row.tsx';
import { TypingIndicator } from './typing-indicator.tsx';
import { ThreadPanel } from './thread-panel.tsx';
import { Timeline } from './timeline.tsx';

export function ChannelPage({
  workspace,
  viewer,
  channelId,
  threadId,
}: {
  workspace: Workspace;
  viewer: Viewer;
  channelId: string;
  threadId: string | undefined;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const members = useMembers(workspace.id);
  const channel = useQuery(channelQuery(channelId));
  const history = useInfiniteQuery(messagesQuery(channelId));
  const outgoing = useOutgoing(channelId, null, viewer.id);
  const sender = useSendMessage();
  const uploads = useUploads(workspace.id);
  const notifyTyping = useTypingNotice(channelId, null);
  const react = useToggleReaction(viewer.id);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [atBottom, setAtBottom] = useState(true);
  const join = useMutation(
    orpc.channels.join.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.channels.key() }),
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );

  const loaded = useMemo(() => (history.data?.pages.flat() ?? []).toReversed(), [history.data]);
  const newestId = history.data?.pages[0]?.[0]?.id;
  useMarkRead(channel.data, newestId, atBottom);

  const rows = useMemo(() => {
    const known = new Set(loaded.map((message) => message.id));
    return buildRows(
      [
        ...loaded.map((message) => ({ message, delivery: 'sent' as const })),
        ...outgoing
          .filter(({ message }) => !known.has(message.id))
          .map(({ message, state }) => ({ message, delivery: state })),
      ],
      !history.hasNextPage && history.isSuccess,
    );
  }, [loaded, outgoing, history.hasNextPage, history.isSuccess]);

  if (channel.isPending) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }
  if (channel.isError) {
    return (
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyTitle>Channel not found</EmptyTitle>
          <EmptyDescription>It may be private or no longer exist.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  const current = channel.data;
  const nameOf = (userId: string) => members.byId.get(userId)?.name ?? 'Unknown';
  const label = channelLabel(current, viewer.id, nameOf);
  const canModerate = workspace.role !== 'member';
  const canPost = current.joined && !current.archivedAt;
  const sendingOf = (message: Message) =>
    outgoing.find((item) => item.message.id === message.id)?.sending;
  const openThread = (id: string | null) =>
    void navigate({
      to: '/$workspace/c/$channelId',
      params: { workspace: workspace.slug, channelId },
      search: id ? { thread: id } : {},
    });

  const context: RowContext = {
    workspaceId: workspace.id,
    workspaceSlug: workspace.slug,
    viewerId: viewer.id,
    members: members.byId,
    canModerate,
    canPost,
    editingId,
    setEditingId,
    openThread: (id) => openThread(id),
    react,
    retry: (message) => {
      const sending = sendingOf(message);
      if (sending) sender.retry(sending);
    },
    discard: (message) => {
      const sending = sendingOf(message);
      if (sending) sender.discard(sending);
    },
  };

  const intro = (
    <div className="px-4 pt-8 pb-4">
      <h2 className="text-xl font-semibold">{current.kind === 'direct' ? label : `#${label}`}</h2>
      <p className="text-sm text-muted-foreground">
        {current.kind === 'direct'
          ? 'This is the beginning of your conversation.'
          : `This is the very beginning of #${label}.`}
      </p>
    </div>
  );

  return (
    <div className="flex h-full min-h-0">
      <section className={cn('flex min-w-0 flex-1 flex-col', threadId && 'hidden md:flex')}>
        <ChannelHeader channel={current} label={label} workspace={workspace} viewerId={viewer.id} />
        {history.isPending ? (
          <div className="flex flex-1 items-center justify-center">
            <Spinner />
          </div>
        ) : (
          <Timeline
            key={channelId}
            rows={rows}
            intro={intro}
            hasOlder={history.hasNextPage}
            loadingOlder={history.isFetchingNextPage}
            loadOlder={() => void history.fetchNextPage()}
            onBottomChange={setAtBottom}
            renderMessage={(row) => (
              <MessageRow
                message={row.message}
                compact={row.compact}
                delivery={row.delivery}
                context={context}
              />
            )}
          />
        )}
        <div className="px-3 pb-1">
          {canPost ? (
            <Composer
              key={channelId}
              placeholder={current.kind === 'direct' ? `Message ${label}` : `Message #${label}`}
              members={members.list}
              uploads={uploads}
              focusOnMount
              onTyping={notifyTyping}
              onSubmit={(body, attachments) => sender.send(channelId, null, body, attachments)}
            />
          ) : current.archivedAt ? (
            <p className="rounded-lg border bg-muted/40 p-3 text-center text-sm text-muted-foreground">
              This channel is archived.
            </p>
          ) : (
            <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/40 p-3">
              <p className="text-sm text-muted-foreground">You are viewing #{label}.</p>
              <Button
                size="sm"
                disabled={join.isPending}
                onClick={() => join.mutate({ channelId })}
              >
                Join channel
              </Button>
            </div>
          )}
          <TypingIndicator channelId={channelId} threadId={null} nameOf={nameOf} />
        </div>
      </section>
      {threadId && (
        <ThreadPanel threadId={threadId} context={context} onClose={() => openThread(null)} />
      )}
    </div>
  );
}
