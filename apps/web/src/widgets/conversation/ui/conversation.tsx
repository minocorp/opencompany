import { useInfiniteQuery } from '@tanstack/react-query';
import { useMemo, useState, type ReactNode } from 'react';
import { Spinner } from '@opencompany/ui/components/spinner';
import { cn } from '@opencompany/ui/lib/utils';
import type { Channel } from '@/entities/channel';
import { useMembers } from '@/entities/member';
import { messagesQuery, type Message } from '@/entities/message';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { buildRows } from '../lib/rows.ts';
import { useMarkRead } from '../model/mark-read.ts';
import { useToggleReaction } from '../model/reactions.ts';
import { useOutgoing, useSendMessage } from '../model/send.ts';
import { useTypingNotice } from '../model/typing.ts';
import { useUploads } from '../model/uploads.ts';
import { Composer } from './composer.tsx';
import { MessageRow, type RowContext } from './message-row.tsx';
import { ThreadPanel } from './thread-panel.tsx';
import { Timeline } from './timeline.tsx';
import { TypingIndicator } from './typing-indicator.tsx';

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
  onOpenThread,
  aside,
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
  onOpenThread?: (messageId: string | null) => void;
  aside?: ReactNode;
}) {
  const members = useMembers(workspace.id);
  const history = useInfiniteQuery(messagesQuery(channel.id));
  const outgoing = useOutgoing(channel.id, null, viewer.id);
  const sender = useSendMessage();
  const uploads = useUploads(workspace.id);
  const notifyTyping = useTypingNotice(channel.id, null);
  const react = useToggleReaction(viewer.id);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [atBottom, setAtBottom] = useState(true);

  const loaded = useMemo(() => (history.data?.pages.flat() ?? []).toReversed(), [history.data]);
  useMarkRead(channel, history.data?.pages[0]?.[0]?.id, atBottom);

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

  const nameOf = (userId: string) => members.byId.get(userId)?.name ?? 'Unknown';
  const sendingOf = (message: Message) =>
    outgoing.find((item) => item.message.id === message.id)?.sending;

  const context: RowContext = {
    workspaceId: workspace.id,
    workspaceSlug: workspace.slug,
    viewerId: viewer.id,
    members: members.byId,
    canModerate: workspace.role !== 'member',
    canPost,
    editingId,
    setEditingId,
    openThread: onOpenThread,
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

  return (
    <div className="flex h-full min-h-0">
      <section className={cn('flex min-w-0 flex-1 flex-col', threadId && 'hidden md:flex')}>
        {header}
        {history.isPending ? (
          <div className="flex flex-1 items-center justify-center">
            <Spinner />
          </div>
        ) : (
          <Timeline
            key={channel.id}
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
              key={channel.id}
              placeholder={placeholder}
              members={members.list}
              uploads={uploads}
              focusOnMount
              onTyping={notifyTyping}
              onSubmit={(body, attachments) => sender.send(channel.id, null, body, attachments)}
            />
          ) : (
            unavailable
          )}
          <TypingIndicator channelId={channel.id} threadId={null} nameOf={nameOf} />
        </div>
      </section>
      {threadId && onOpenThread ? (
        <ThreadPanel threadId={threadId} context={context} onClose={() => onOpenThread(null)} />
      ) : (
        aside
      )}
    </div>
  );
}
