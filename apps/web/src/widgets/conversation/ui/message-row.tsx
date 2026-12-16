import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@opencompany/ui/components/context-menu';
import { cn } from '@opencompany/ui/lib/utils';
import { nameLookup, type Member } from '@/entities/member';
import { MessageView, previewText, storeMessage, type Message } from '@/entities/message';
import { orpc, toastError } from '@/shared/api';
import { ContextMenuActions } from '@/shared/ui';
import type { Delivery } from '../lib/rows.ts';
import { recordEmoji, useFrequentEmoji } from '../model/frequent-emoji.ts';
import { reactedBy } from '../model/reactions.ts';
import { Composer } from './composer.tsx';
import { MessageAuthor, MessageAvatar } from './message-author.tsx';
import { MessageContent } from './message-content.tsx';
import { MessageToolbar } from './message-toolbar.tsx';
import { ReactionBar } from './reaction-bar.tsx';
import { ThreadSummary } from './thread-summary.tsx';
import { useMessageActions } from './use-message-actions.tsx';

export type RowContext = {
  workspace: { id: string; slug: string };
  viewerId: string;
  members: Map<string, Member>;
  direct: boolean;
  canModerate: boolean;
  canPost: boolean;
  editingId: string | null;
  setEditingId: (id: string | null) => void;
  openThread?: ((message: Message) => void) | undefined;
  markUnread?: ((message: Message) => void) | undefined;
  highlightedId?: string | undefined;
  react: (message: Message, emoji: string) => void;
  retry: (message: Message) => void;
  discard: (message: Message) => void;
};

export function MessageRow({
  message,
  compact,
  delivery,
  context,
}: {
  message: Message;
  compact: boolean;
  delivery: Delivery;
  context: RowContext;
}) {
  const queryClient = useQueryClient();
  const edit = useMutation(
    orpc.messages.edit.mutationOptions({
      onSuccess: (updated) => storeMessage(queryClient, updated),
      onError: toastError,
    }),
  );
  const { actions, dialogs, canDelete, canEdit, canReply, deleteNow } = useMessageActions(
    message,
    delivery,
    context,
  );
  const favourites = useFrequentEmoji(5);
  const frequent = favourites.slice(0, 3);

  const author = message.authorId ? context.members.get(message.authorId) : undefined;
  const nameOf = nameLookup(context.members, 'unknown');
  const editing = context.editingId === message.id;
  const canReact = context.canPost && delivery === 'sent';

  const react = (emoji: string) => {
    if (!reactedBy(message, emoji, context.viewerId)) recordEmoji(emoji);
    context.react(message, emoji);
  };

  return (
    <ContextMenu disabled={editing || (actions.length === 0 && !canReact)}>
      <ContextMenuTrigger
        data-message-id={message.id}
        className={cn(
          'select-text data-popup-open:bg-muted/40 [@media(hover:none)]:select-none',
          context.highlightedId === message.id && 'message-highlight',
        )}
      >
        <MessageView
          message={message}
          compact={compact && !editing}
          state={delivery}
          preface={
            message.toolUse?.tool && message.toolUse.userId ? (
              <>
                <span className="font-medium text-foreground/80">
                  {nameOf(message.toolUse.userId)}
                </span>{' '}
                used <span className="font-mono">/{message.toolUse.tool}</span>
              </>
            ) : (
              message.alsoInChannel &&
              message.threadId &&
              (context.openThread ? (
                <button
                  type="button"
                  className="max-w-full cursor-pointer truncate text-left hover:underline"
                  onClick={() => context.openThread!(message)}
                >
                  Replied to a thread
                  {message.threadPreview && `: ${previewText(message.threadPreview, nameOf)}`}
                </button>
              ) : (
                'Also sent to the channel'
              ))
            )
          }
          avatar={<MessageAvatar message={message} author={author} context={context} />}
          author={<MessageAuthor message={message} author={author} context={context} />}
          actions={
            editing || delivery === 'pending' ? undefined : (
              <MessageToolbar
                message={message}
                failed={delivery === 'failed'}
                context={context}
                frequent={frequent}
                canReact={canReact}
                react={react}
                actions={actions}
                canReply={canReply}
                canEdit={canEdit}
                canDelete={canDelete}
                deleteNow={deleteNow}
              />
            )
          }
          body={
            editing ? (
              <Composer
                className="my-1"
                variant="edit"
                placeholder="Edit message"
                workspace={context.workspace}
                viewerId={context.viewerId}
                initialBody={message.body}
                focusOnMount
                onCancel={() => context.setEditingId(null)}
                onSubmit={(body) => {
                  context.setEditingId(null);
                  if (body && body !== message.body) edit.mutate({ messageId: message.id, body });
                }}
              />
            ) : (
              <MessageContent message={message} context={context} />
            )
          }
          footer={
            <>
              <ReactionBar
                message={message}
                viewerId={context.viewerId}
                nameOf={nameOf}
                canReact={canReact}
                onToggle={(_, emoji) => react(emoji)}
              />
              {context.openThread && message.replyCount > 0 && !message.threadId && (
                <ThreadSummary
                  message={message}
                  members={context.members}
                  onOpen={() => context.openThread!(message)}
                />
              )}
            </>
          }
        />
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-48">
        {canReact && (
          <>
            <div className="flex gap-0.5">
              {favourites.map((emoji) => (
                <ContextMenuItem
                  key={emoji}
                  aria-label={`React with ${emoji}`}
                  className="size-8 justify-center p-0 text-base"
                  onClick={() => react(emoji)}
                >
                  {emoji}
                </ContextMenuItem>
              ))}
            </div>
            {actions.length > 0 && <ContextMenuSeparator />}
          </>
        )}
        <ContextMenuActions actions={actions} />
      </ContextMenuContent>
      {dialogs}
    </ContextMenu>
  );
}
