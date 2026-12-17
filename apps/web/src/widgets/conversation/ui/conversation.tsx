import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { cn } from '@opencompany/ui/lib/utils';
import { channelPlace, type Channel } from '@/entities/channel';
import { nameLookup, useMembers } from '@/entities/member';
import { messageQuery, messagesQuery, type Message } from '@/entities/message';
import type { Viewer } from '@/entities/session';
import { isManager, type Workspace } from '@/entities/workspace';
import { orpc, toastError } from '@/shared/api';
import { Loading, LoadError } from '@/shared/ui';
import { buildRows, editLastOwn, mergeOutgoing, type ActivityItem } from '../lib/rows.ts';
import { draftKey } from '../model/drafts.ts';
import { useMarkRead } from '../model/mark-read.ts';
import { useToggleReaction } from '../model/reactions.ts';
import { useOutgoing, useSendMessage } from '../model/send.ts';
import { useTypingNotice } from '../model/typing.ts';
import { useUploads } from '../model/uploads.ts';
import { CommandForm } from './command-form.tsx';
import { Composer } from './composer.tsx';
import { MessageRow, type RowContext } from './message-row.tsx';
import { ThreadPanel } from './thread-panel.tsx';
import { Timeline } from './timeline.tsx';
import { RunStrip } from './run-strip.tsx';
import { TypingIndicator } from './typing-indicator.tsx';
import { usePrivateRows } from './use-private-rows.tsx';
import { useSlashAssist } from './use-slash-assist.ts';

export function Conversation({
  workspace,
  viewer,
  channel,
  header,
  intro,
  placeholder,
  canPost,
  unavailable,
  threadId,
  focusMessageId,
  onOpenThread,
  aside,
  layout = 'chat',
  activity,
}: {
  workspace: Workspace;
  viewer: Viewer;
  channel: Channel;
  header: ReactNode;
  intro: ReactNode;
  placeholder: string;
  canPost: boolean;
  unavailable?: ReactNode;
  threadId?: string | undefined;
  focusMessageId?: string | undefined;
  onOpenThread?: (messageId: string | null) => void;
  aside?: ReactNode;
  layout?: 'chat' | 'comments';
  activity?: ActivityItem[];
}) {
  const queryClient = useQueryClient();
  const members = useMembers(workspace.id);
  const history = useInfiniteQuery(messagesQuery(channel.id));
  const outgoing = useOutgoing(channel.id, null, viewer.id);
  const sender = useSendMessage();
  const uploads = useUploads(workspace.id);
  const notifyTyping = useTypingNotice(channel.id, null);
  const react = useToggleReaction(viewer.id);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [atBottom, setAtBottom] = useState(true);
  const [readMarker, setReadMarker] = useState<{ after: string; viewerId: string | null } | null>(
    () =>
      channel.joined && channel.lastReadMessageId
        ? { after: channel.lastReadMessageId, viewerId: viewer.id }
        : null,
  );
  const [holdingUnread, setHoldingUnread] = useState(false);
  const markUnread = useMutation(
    orpc.channels.markUnread.mutationOptions({
      onError: toastError,
    }),
  );

  const loaded = useMemo(() => (history.data?.pages.flat() ?? []).toReversed(), [history.data]);
  const commandable =
    layout === 'chat' && channel.kind !== 'issue' && channel.kind !== 'document' && canPost;
  const slash = useSlashAssist({
    workspaceId: workspace.id,
    channel,
    threadId: null,
    send: (body) => sender.send(channel.id, null, body, []),
  });
  const privateRows = usePrivateRows({
    workspace,
    viewerId: viewer.id,
    channelId: channel.id,
    threadId: null,
    members: members.byId,
    messages: loaded,
    enabled: commandable,
  });
  const privately = useMemo(
    () =>
      [...(activity ?? []), ...privateRows].toSorted(
        (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
      ),
    [activity, privateRows],
  );
  useMarkRead(channel, history.data?.pages[0]?.[0]?.id, atBottom && !holdingUnread);

  const rows = useMemo(
    () =>
      buildRows(
        mergeOutgoing(loaded, outgoing),
        !history.hasNextPage && history.isSuccess,
        readMarker && layout === 'chat' ? readMarker : undefined,
        privately,
      ),
    [loaded, outgoing, history.hasNextPage, history.isSuccess, readMarker, layout, privately],
  );
  const focusInChannel = threadId ? undefined : focusMessageId;
  const focusLoaded = focusInChannel ? loaded.some(({ id }) => id === focusInChannel) : true;
  const oldestLoaded = loaded[0]?.id;
  useEffect(() => {
    if (focusLoaded || !focusInChannel || !oldestLoaded || oldestLoaded < focusInChannel) return;
    if (history.hasNextPage && !history.isFetchingNextPage) void history.fetchNextPage();
  }, [focusLoaded, focusInChannel, oldestLoaded, history]);
  const lastRead = channel.lastReadMessageId;
  const newCount = channel.joined
    ? loaded.filter(
        (message) =>
          message.authorId !== viewer.id &&
          !message.deletedAt &&
          (!lastRead || message.id > lastRead),
      ).length
    : 0;

  const nameOf = nameLookup(members.byId);
  const editLast = () => editLastOwn(loaded, viewer.id, setEditingId);
  const sendingOf = (message: Message) =>
    outgoing.find((item) => item.message.id === message.id)?.sending;

  const context: RowContext = {
    workspace,
    viewerId: viewer.id,
    members: members.byId,
    direct: channel.kind === 'direct',
    canModerate: isManager(workspace),
    canPost,
    editingId,
    setEditingId,
    highlightedId: focusMessageId,
    markUnread:
      channel.joined && layout === 'chat'
        ? (message) => {
            const index = loaded.findIndex(({ id }) => id === message.id);
            setReadMarker({ after: loaded[index - 1]?.id ?? '', viewerId: null });
            setHoldingUnread(true);
            markUnread.mutate({ channelId: channel.id, messageId: message.id });
          }
        : undefined,
    openThread:
      onOpenThread &&
      ((message) => {
        if (message.threadId) {
          onOpenThread(message.threadId);
          return;
        }
        queryClient.setQueryData(messageQuery(message.id).queryKey, message);
        onOpenThread(message.id);
      }),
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

  const comments = layout === 'comments';
  const composer = (variant: 'chat' | 'comment') => (
    <Composer
      key={channel.id}
      placeholder={placeholder}
      workspace={workspace}
      viewerId={viewer.id}
      uploads={uploads}
      variant={variant}
      focusOnMount={variant === 'chat'}
      onTyping={notifyTyping}
      onEditLast={editLast}
      draft={draftKey(viewer.id, channel.id, null)}
      {...(variant === 'chat' && commandable && { assist: slash.assist, ref: slash.controls })}
      onSubmit={(body, attachments, text) =>
        slash.submit(variant === 'chat' && commandable, text, attachments, () => {
          setHoldingUnread(false);
          sender.send(channel.id, null, body, attachments);
        })
      }
    />
  );

  return (
    <div className="flex h-full min-h-0">
      <section className={cn('flex min-w-0 flex-1 flex-col', threadId && 'hidden md:flex')}>
        {header}
        {history.isPending && <Loading className="flex-1" />}
        {history.isLoadingError && (
          <LoadError className="flex-1" onRetry={() => void history.refetch()} />
        )}
        {history.data && (
          <Timeline
            key={channel.id}
            rows={rows}
            intro={intro}
            hasOlder={history.hasNextPage}
            loadingOlder={history.isFetchingNextPage}
            loadOlder={() => void history.fetchNextPage()}
            onBottomChange={setAtBottom}
            anchor={comments ? 'top' : 'bottom'}
            inset={comments}
            newCount={newCount}
            focusKey={focusLoaded ? focusInChannel : undefined}
            footer={
              comments && (
                <div className="px-4 pt-3 pb-10">
                  {canPost ? composer('comment') : unavailable}
                  <TypingIndicator channelId={channel.id} threadId={null} nameOf={nameOf} />
                </div>
              )
            }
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
        {!comments && (
          <div className="px-4 pt-2 pb-1">
            <RunStrip channelId={channel.id} threadId={null} context={context} />
            {slash.form && <CommandForm key={slash.form.command.key} {...slash.form} />}
            {canPost ? (
              <div className={cn(slash.form && 'hidden')}>{composer('chat')}</div>
            ) : (
              unavailable
            )}
            <TypingIndicator channelId={channel.id} threadId={null} nameOf={nameOf} />
          </div>
        )}
      </section>
      {threadId && onOpenThread ? (
        <ThreadPanel
          key={threadId}
          channel={channel}
          commandable={commandable}
          threadId={threadId}
          place={channelPlace(channel, viewer.id, nameOf)}
          focusMessageId={focusMessageId}
          context={context}
          onClose={() => onOpenThread(null)}
        />
      ) : (
        aside
      )}
    </div>
  );
}
