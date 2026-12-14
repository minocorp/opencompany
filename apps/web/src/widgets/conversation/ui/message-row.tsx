import { useMutation, useQueryClient } from '@tanstack/react-query';
import { SmilePlusIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@opencompany/ui/components/context-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { MemberAvatar, StatusEmoji, UserAvatar, type Member } from '@/entities/member';
import {
  MessageAttachments,
  MessageBody,
  MessageView,
  storeMessage,
  type Message,
} from '@/entities/message';
import { IssueReference } from '@/entities/issue';
import { errorMessage, orpc } from '@/shared/api';
import { ContextMenuActions, EmojiPopover } from '@/shared/ui';
import type { Delivery } from '../lib/rows.ts';
import { Composer } from './composer.tsx';
import { ReactionBar } from './reaction-bar.tsx';
import { useMessageActions, type MessageAction } from './use-message-actions.tsx';

export type RowContext = {
  workspaceId: string;
  workspaceSlug: string;
  viewerId: string;
  members: Map<string, Member>;
  canModerate: boolean;
  canPost: boolean;
  editingId: string | null;
  setEditingId: (id: string | null) => void;
  openThread?: ((messageId: string) => void) | undefined;
  react: (message: Message, emoji: string) => void;
  retry: (message: Message) => void;
  discard: (message: Message) => void;
};

const quickReactions = ['👍', '❤️', '😂', '🎉', '👀'];

function ToolbarAction({ action }: { action: MessageAction }) {
  const Icon = action.icon;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={action.label}
            onClick={action.onSelect}
          />
        }
      >
        <Icon />
      </TooltipTrigger>
      <TooltipContent>{action.label}</TooltipContent>
    </Tooltip>
  );
}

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
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );
  const { actions, dialogs } = useMessageActions(message, delivery, context);

  const author = message.authorId ? context.members.get(message.authorId) : undefined;
  const nameOf = (userId: string) => context.members.get(userId)?.name ?? 'unknown';
  const editing = context.editingId === message.id;
  const canReact = context.canPost && delivery === 'sent';

  const toolbar = editing ? undefined : (
    <>
      {canReact && (
        <EmojiPopover
          onPick={(emoji) => context.react(message, emoji)}
          trigger={
            <Button size="icon-sm" variant="ghost" aria-label="Add reaction">
              <SmilePlusIcon />
            </Button>
          }
        />
      )}
      {actions
        .filter((action) => action.inToolbar)
        .map((action) => (
          <ToolbarAction key={action.label} action={action} />
        ))}
    </>
  );

  return (
    <ContextMenu disabled={editing || (actions.length === 0 && !canReact)}>
      <ContextMenuTrigger className="select-text data-popup-open:bg-muted/40 [@media(hover:none)]:select-none">
        <MessageView
          message={message}
          compact={compact && !editing}
          state={delivery}
          avatar={
            author ? (
              <MemberAvatar member={author} className="size-8" />
            ) : (
              <UserAvatar name="?" kind="human" className="size-8" />
            )
          }
          author={
            <span className="inline-flex items-center gap-1">
              {author?.name ?? 'Unknown'}
              {author && <StatusEmoji status={author.status} />}
            </span>
          }
          actions={toolbar}
          body={
            editing ? (
              <Composer
                className="my-1"
                placeholder="Edit message"
                members={[...context.members.values()]}
                initialBody={message.body}
                focusOnMount
                onCancel={() => context.setEditingId(null)}
                onSubmit={(body) => {
                  context.setEditingId(null);
                  if (body && body !== message.body) edit.mutate({ messageId: message.id, body });
                }}
              />
            ) : (
              <>
                {message.body && (
                  <MessageBody
                    body={message.body}
                    mention={(userId) => (
                      <span className="rounded bg-primary/10 px-0.5 font-medium text-primary">
                        @{nameOf(userId)}
                      </span>
                    )}
                    reference={(identifier) => (
                      <IssueReference
                        workspace={{ id: context.workspaceId, slug: context.workspaceSlug }}
                        identifier={identifier}
                      />
                    )}
                  />
                )}
                <MessageAttachments attachments={message.attachments} />
              </>
            )
          }
          footer={
            <>
              <ReactionBar
                message={message}
                viewerId={context.viewerId}
                nameOf={nameOf}
                canReact={canReact}
                onToggle={context.react}
              />
              {context.openThread && message.replyCount > 0 && !message.threadId && (
                <button
                  type="button"
                  className="mt-1 text-xs font-medium text-primary hover:underline"
                  onClick={() => context.openThread!(message.id)}
                >
                  {message.replyCount} {message.replyCount === 1 ? 'reply' : 'replies'}
                </button>
              )}
            </>
          }
        />
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-48">
        {canReact && (
          <>
            <div className="flex gap-0.5">
              {quickReactions.map((emoji) => (
                <ContextMenuItem
                  key={emoji}
                  aria-label={`React with ${emoji}`}
                  className="size-8 justify-center p-0 text-base"
                  onClick={() => context.react(message, emoji)}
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
