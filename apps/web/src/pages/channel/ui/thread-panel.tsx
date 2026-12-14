import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { XIcon } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { Spinner } from '@opencompany/ui/components/spinner';
import { messageQuery, repliesQuery } from '@/entities/message';
import { useOutgoing, useSendMessage } from '../model/send.ts';
import { useTypingNotice } from '../model/typing.ts';
import { useUploads } from '../model/uploads.ts';
import { buildRows } from '../lib/rows.ts';
import { Composer } from './composer.tsx';
import { MessageRow, type RowContext } from './message-row.tsx';
import { TypingIndicator } from './typing-indicator.tsx';

export function ThreadPanel({
  threadId,
  context,
  onClose,
}: {
  threadId: string;
  context: RowContext;
  onClose: () => void;
}) {
  const root = useQuery(messageQuery(threadId));
  const replies = useInfiniteQuery(repliesQuery(threadId));
  const { send } = useSendMessage();
  const uploads = useUploads(context.workspaceId);
  const notifyTyping = useTypingNotice(root.data?.channelId ?? '', threadId);
  const outgoing = useOutgoing(root.data?.channelId ?? '', threadId, context.viewerId);
  const scroller = useRef<HTMLDivElement>(null);

  const loaded = replies.data?.pages.flat() ?? [];
  const known = new Set(loaded.map((message) => message.id));
  const rows = buildRows(
    [
      ...loaded.map((message) => ({ message, delivery: 'sent' as const })),
      ...outgoing
        .filter(({ message }) => !known.has(message.id))
        .map(({ message, state }) => ({ message, delivery: state })),
    ],
    false,
  );

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = replies;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [rows.length]);

  return (
    <aside className="flex h-full w-full flex-col border-l bg-background md:w-[420px]">
      <header className="flex h-12 shrink-0 items-center border-b px-4">
        <h2 className="font-semibold">Thread</h2>
        <Button
          size="icon-sm"
          variant="ghost"
          className="ml-auto"
          aria-label="Close thread"
          onClick={onClose}
        >
          <XIcon />
        </Button>
      </header>
      <div ref={scroller} className="flex-1 overflow-y-auto pb-2">
        {root.isPending ? (
          <div className="flex justify-center p-6">
            <Spinner />
          </div>
        ) : root.isError ? (
          <p className="p-4 text-sm text-muted-foreground">This thread is not available.</p>
        ) : (
          <>
            <MessageRow
              message={root.data}
              compact={false}
              delivery="sent"
              context={{ ...context, openThread: undefined }}
            />
            <div className="flex items-center gap-3 px-4 py-2">
              <span className="text-xs text-muted-foreground">
                {root.data.replyCount} {root.data.replyCount === 1 ? 'reply' : 'replies'}
              </span>
              <div className="h-px flex-1 bg-border" />
            </div>
            {rows.map((row) =>
              row.kind === 'message' ? (
                <MessageRow
                  key={row.key}
                  message={row.message}
                  compact={row.compact}
                  delivery={row.delivery}
                  context={{ ...context, openThread: undefined }}
                />
              ) : null,
            )}
          </>
        )}
      </div>
      {root.data && context.canPost && !root.data.deletedAt && (
        <div className="px-3 pb-1">
          <Composer
            key={threadId}
            placeholder="Reply…"
            members={[...context.members.values()]}
            uploads={uploads}
            focusOnMount
            onTyping={notifyTyping}
            onSubmit={(body, attachments) => send(root.data.channelId, threadId, body, attachments)}
          />
          <TypingIndicator
            channelId={root.data.channelId}
            threadId={threadId}
            nameOf={(userId) => context.members.get(userId)?.name ?? 'Someone'}
          />
        </div>
      )}
    </aside>
  );
}
