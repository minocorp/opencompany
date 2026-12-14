import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { XIcon } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { Checkbox } from '@opencompany/ui/components/checkbox';
import { Spinner } from '@opencompany/ui/components/spinner';
import { cn } from '@opencompany/ui/lib/utils';
import type { Channel } from '@/entities/channel';
import { messageQuery, repliesQuery } from '@/entities/message';
import { draftKey } from '../model/drafts.ts';
import { useOutgoing, useSendMessage } from '../model/send.ts';
import { useTypingNotice } from '../model/typing.ts';
import { useUploads } from '../model/uploads.ts';
import { buildRows } from '../lib/rows.ts';
import { Composer } from './composer.tsx';
import { MessageRow, type RowContext } from './message-row.tsx';
import { RunStrip } from './run-strip.tsx';
import { TypingIndicator } from './typing-indicator.tsx';
import { usePrivateRows } from './use-private-rows.tsx';
import { useSlashAssist } from './use-slash-assist.tsx';

export function ThreadPanel({
  channel,
  commandable,
  threadId,
  place,
  focusMessageId,
  context,
  onClose,
}: {
  channel: Channel;
  commandable: boolean;
  threadId: string;
  place: string;
  focusMessageId?: string | undefined;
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
  const panel = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  useLayoutEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const element = panel.current;
    if (!element) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) close.current();
    };
    element.addEventListener('keydown', escape);
    return () => element.removeEventListener('keydown', escape);
  }, []);

  const [broadcastIn, setBroadcastIn] = useState<string | null>(null);
  const alsoInChannel = broadcastIn === threadId;
  const broadcastable = channel.kind !== 'issue' && channel.kind !== 'document';
  const loaded = useMemo(() => replies.data?.pages.flat() ?? [], [replies.data]);
  const workspace = { id: context.workspaceId, slug: context.workspaceSlug };
  const slash = useSlashAssist({
    workspaceId: context.workspaceId,
    channel,
    threadId,
    members: context.members,
    send: (body) => send(channel.id, threadId, body, []),
  });
  const privateRows = usePrivateRows({
    workspace,
    viewerId: context.viewerId,
    channelId: channel.id,
    threadId,
    members: context.members,
    messages: loaded,
    enabled: commandable,
  });
  const known = new Set(loaded.map((message) => message.id));
  const rows = buildRows(
    [
      ...loaded.map((message) => ({ message, delivery: 'sent' as const })),
      ...outgoing
        .filter(({ message }) => !known.has(message.id))
        .map(({ message, state }) => ({ message, delivery: state })),
    ],
    false,
    undefined,
    privateRows,
  );

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = replies;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const focusShown = Boolean(focusMessageId && loaded.some(({ id }) => id === focusMessageId));
  const focused = useRef(false);
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    if (focusShown && !focused.current) {
      focused.current = true;
      element
        .querySelector(`[data-message-id="${focusMessageId}"]`)
        ?.scrollIntoView({ block: 'center' });
      return;
    }
    if (!focused.current) element.scrollTop = element.scrollHeight;
  }, [rows.length, focusShown, focusMessageId]);

  return (
    <aside
      ref={panel}
      aria-label="Thread"
      className="flex h-full w-full flex-col border-l bg-background md:w-[420px]"
    >
      <header className="flex h-12 shrink-0 items-center border-b px-4">
        <h2 className="flex min-w-0 items-baseline gap-2">
          <span className="font-semibold">Thread</span>
          <span className="truncate text-sm text-muted-foreground">{place}</span>
        </h2>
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
              ) : row.kind === 'activity' ? (
                <div key={row.key}>{row.content}</div>
              ) : null,
            )}
          </>
        )}
      </div>
      {root.data && context.canPost && !root.data.deletedAt && (
        <div className="px-3 pb-1">
          <RunStrip channelId={root.data.channelId} threadId={threadId} context={context} />
          {slash.commandForm}
          <div className={cn(slash.commandForm && 'hidden')}>
            <Composer
              key={threadId}
              placeholder="Reply…"
              workspace={workspace}
              viewerId={context.viewerId}
              uploads={uploads}
              focusOnMount
              draft={draftKey(root.data.channelId, threadId)}
              onCancel={onClose}
              onTyping={notifyTyping}
              onEditLast={() => {
                const last = loaded.findLast(
                  (message) => message.authorId === context.viewerId && !message.deletedAt,
                );
                if (!last) return false;
                context.setEditingId(last.id);
                return true;
              }}
              {...(commandable && { assist: slash.assist, ref: slash.controls })}
              onSubmit={(body, attachments, text) => {
                if (commandable && attachments.length === 0) {
                  const outcome = slash.intercept(text);
                  if (outcome === 'keep') return false;
                  if (outcome === 'handled') return;
                }
                send(root.data.channelId, threadId, body, attachments, alsoInChannel);
                setBroadcastIn(null);
              }}
            />
          </div>
          <div className="flex items-center gap-3">
            {broadcastable && (
              <label className="flex shrink-0 cursor-pointer items-center gap-1.5 px-1 text-xs text-muted-foreground">
                <Checkbox
                  checked={alsoInChannel}
                  onCheckedChange={(checked) => setBroadcastIn(checked ? threadId : null)}
                />
                Also send to {place}
              </label>
            )}
            <div className="min-w-0 flex-1">
              <TypingIndicator
                channelId={root.data.channelId}
                threadId={threadId}
                nameOf={(userId) => context.members.get(userId)?.name ?? 'Someone'}
              />
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
