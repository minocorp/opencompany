import { useInfiniteQuery, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Checkbox } from '@opencompany/ui/components/checkbox';
import { Spinner } from '@opencompany/ui/components/spinner';
import { cn } from '@opencompany/ui/lib/utils';
import type { Channel } from '@/entities/channel';
import { nameLookup } from '@/entities/member';
import { messageQuery, repliesQuery, type Message } from '@/entities/message';
import { isNotFound } from '@/shared/api';
import { LoadError, SidePanel } from '@/shared/ui';
import { draftKey } from '../model/drafts.ts';
import { useOutgoing, useSendMessage } from '../model/send.ts';
import { useTypingNotice } from '../model/typing.ts';
import { useUploads } from '../model/uploads.ts';
import { buildRows, editLastOwn, mergeOutgoing } from '../lib/rows.ts';
import { CommandForm } from './command-form.tsx';
import { Composer } from './composer.tsx';
import { MessageRow, type RowContext } from './message-row.tsx';
import { RunStrip } from './run-strip.tsx';
import { Timeline } from './timeline.tsx';
import { TypingIndicator } from './typing-indicator.tsx';
import { usePrivateRows } from './use-private-rows.tsx';
import { useSlashAssist } from './use-slash-assist.ts';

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
  const uploads = useUploads(context.workspace.id);
  const notifyTyping = useTypingNotice(root.data?.channelId ?? '', threadId);
  const outgoing = useOutgoing(root.data?.channelId ?? '', threadId, context.viewerId);
  const [broadcastIn, setBroadcastIn] = useState<string | null>(null);
  const alsoInChannel = broadcastIn === threadId;
  const broadcastable = channel.kind !== 'issue' && channel.kind !== 'document';
  const loaded = useMemo(() => replies.data?.pages.flat() ?? [], [replies.data]);
  const slash = useSlashAssist({
    workspaceId: context.workspace.id,
    channel,
    threadId,
    send: (body) => send(channel.id, threadId, body, []),
  });
  const privateRows = usePrivateRows({
    workspace: context.workspace,
    viewerId: context.viewerId,
    channelId: channel.id,
    threadId,
    members: context.members,
    messages: loaded,
    enabled: commandable,
  });
  const rows = buildRows(mergeOutgoing(loaded, outgoing), true, undefined, privateRows);

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = replies;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const focusInThread = focusMessageId && loaded.some(({ id }) => id === focusMessageId);
  const threadContext = { ...context, openThread: undefined };

  return (
    <SidePanel
      label="Thread"
      title={
        <>
          Thread <span className="font-normal text-muted-foreground">{place}</span>
        </>
      }
      onClose={onClose}
    >
      <Timeline
        rows={rows}
        intro={<ThreadRoot root={root} context={threadContext} />}
        hasOlder={false}
        loadingOlder={false}
        loadOlder={() => {}}
        focusKey={focusInThread ? focusMessageId : undefined}
        renderMessage={(row) => (
          <MessageRow
            message={row.message}
            compact={row.compact}
            delivery={row.delivery}
            context={threadContext}
          />
        )}
      />
      {root.data && context.canPost && !root.data.deletedAt && (
        <div className="px-4 pt-2 pb-1">
          <RunStrip channelId={root.data.channelId} threadId={threadId} context={context} />
          {slash.form && <CommandForm key={slash.form.command.key} {...slash.form} />}
          <div className={cn(slash.form && 'hidden')}>
            <Composer
              key={threadId}
              placeholder="Reply…"
              workspace={context.workspace}
              viewerId={context.viewerId}
              uploads={uploads}
              focusOnMount
              draft={draftKey(context.viewerId, root.data.channelId, threadId)}
              onCancel={onClose}
              onTyping={notifyTyping}
              onEditLast={() => editLastOwn(loaded, context.viewerId, context.setEditingId)}
              {...(commandable && { assist: slash.assist, ref: slash.controls })}
              onSubmit={(body, attachments, text) =>
                slash.submit(commandable, text, attachments, () => {
                  send(root.data.channelId, threadId, body, attachments, alsoInChannel);
                  setBroadcastIn(null);
                })
              }
            />
          </div>
          {broadcastable && (
            <label className="flex min-w-0 cursor-pointer items-center gap-2 py-0.5 text-xs text-muted-foreground">
              <Checkbox
                checked={alsoInChannel}
                onCheckedChange={(checked) => setBroadcastIn(checked ? threadId : null)}
              />
              <span className="truncate">Also send to {place}</span>
            </label>
          )}
          <TypingIndicator
            channelId={root.data.channelId}
            threadId={threadId}
            nameOf={nameLookup(context.members)}
          />
        </div>
      )}
    </SidePanel>
  );
}

/** The thread's first message and how many replies follow it. */
function ThreadRoot({ root, context }: { root: UseQueryResult<Message>; context: RowContext }) {
  if (root.isPending)
    return (
      <div className="flex justify-center p-6">
        <Spinner />
      </div>
    );
  if (root.isError)
    return isNotFound(root.error) ? (
      <p className="px-4 py-3 text-sm text-muted-foreground">This thread is not available.</p>
    ) : (
      <LoadError className="py-8" onRetry={() => void root.refetch()} />
    );
  const { replyCount } = root.data;
  return (
    <>
      <MessageRow message={root.data} compact={false} delivery="sent" context={context} />
      {replyCount > 0 && (
        <p className="px-4 py-2 text-xs text-muted-foreground">
          {replyCount} {replyCount === 1 ? 'reply' : 'replies'}
        </p>
      )}
    </>
  );
}
