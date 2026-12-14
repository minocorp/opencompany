import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  MessageSquareIcon,
  MoreHorizontalIcon,
  PencilIcon,
  RotateCwIcon,
  SmilePlusIcon,
  Trash2Icon,
  XIcon,
  type LucideIcon,
} from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@opencompany/ui/components/context-menu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@opencompany/ui/components/dropdown-menu';
import { Spinner } from '@opencompany/ui/components/spinner';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { cn } from '@opencompany/ui/lib/utils';
import {
  BotBadge,
  MemberAvatar,
  MemberProfile,
  StatusEmoji,
  UserAvatar,
  type Member,
} from '@/entities/member';
import {
  MessageAttachments,
  MessageBody,
  previewText,
  MessageView,
  storeMessage,
  type Message,
} from '@/entities/message';
import { CallCard } from '@/features/call';
import { AppFrame, BotUi, isRenderable } from '@/features/bot-ui';
import { useMessageRenderers } from '@/features/rich-text';
import { errorMessage, orpc } from '@/shared/api';
import { useShiftHeld } from '@/shared/lib';
import { ContextMenuActions, DropdownMenuActions, EmojiPopover } from '@/shared/ui';
import type { Delivery } from '../lib/rows.ts';
import { recordEmoji, useFrequentEmoji } from '../model/frequent-emoji.ts';
import { reactedBy } from '../model/reactions.ts';
import { Composer } from './composer.tsx';
import { ReactionBar } from './reaction-bar.tsx';
import { ThreadSummary } from './thread-summary.tsx';
import { useMessageActions } from './use-message-actions.tsx';

export type RowContext = {
  workspaceId: string;
  workspaceSlug: string;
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

function ToolbarButton({
  label,
  onClick,
  destructive = false,
  children,
}: {
  label: string;
  onClick?: () => void;
  destructive?: boolean;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={label}
            className={cn(
              destructive && 'text-destructive hover:bg-destructive/10 hover:text-destructive',
            )}
            onClick={onClick}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function IconAction({
  label,
  icon: Icon,
  onClick,
  destructive,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  destructive?: boolean;
}) {
  return (
    <ToolbarButton label={label} onClick={onClick} destructive={destructive ?? false}>
      <Icon />
    </ToolbarButton>
  );
}

const Divider = () => <span aria-hidden className="mx-0.5 h-4 w-px bg-border" />;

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
  const { actions, dialogs, canDelete, canEdit, canReply, deleteNow } = useMessageActions(
    message,
    delivery,
    context,
  );
  const favourites = useFrequentEmoji(5);
  const frequent = favourites.slice(0, 3);
  const shiftHeld = useShiftHeld();

  const author = message.authorId ? context.members.get(message.authorId) : undefined;
  const nameOf = (userId: string) => context.members.get(userId)?.name ?? 'unknown';
  const workspace = { id: context.workspaceId, slug: context.workspaceSlug };
  const renderers = useMessageRenderers(workspace, context.viewerId);
  const editing = context.editingId === message.id;
  const canReact = context.canPost && delivery === 'sent';

  const react = (emoji: string) => {
    if (!reactedBy(message, emoji, context.viewerId)) recordEmoji(emoji);
    context.react(message, emoji);
  };

  const profile = (trigger: ReactElement, children?: ReactNode) =>
    author ? (
      <MemberProfile
        workspace={workspace}
        member={author}
        viewerId={context.viewerId}
        trigger={trigger}
      >
        {children}
      </MemberProfile>
    ) : (
      children
    );

  const toolbar = editing ? undefined : delivery === 'failed' ? (
    <>
      <IconAction label="Retry" icon={RotateCwIcon} onClick={() => context.retry(message)} />
      <IconAction
        label="Discard"
        icon={XIcon}
        destructive
        onClick={() => context.discard(message)}
      />
    </>
  ) : delivery === 'sent' ? (
    <>
      {canReact && (
        <>
          {frequent.map((emoji) => (
            <ToolbarButton key={emoji} label={`React with ${emoji}`} onClick={() => react(emoji)}>
              <span className="text-base leading-none">{emoji}</span>
            </ToolbarButton>
          ))}
          <EmojiPopover
            onPick={react}
            trigger={
              <Button size="icon-sm" variant="ghost" aria-label="Add reaction">
                <SmilePlusIcon />
              </Button>
            }
          />
          <Divider />
        </>
      )}
      {canReply && (
        <IconAction
          label="Reply in thread"
          icon={MessageSquareIcon}
          onClick={() => context.openThread!(message)}
        />
      )}
      {canEdit && (
        <IconAction
          label="Edit message"
          icon={PencilIcon}
          onClick={() => context.setEditingId(message.id)}
        />
      )}
      {shiftHeld && canDelete ? (
        <IconAction label="Delete message" icon={Trash2Icon} destructive onClick={deleteNow} />
      ) : (
        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger
              render={
                <DropdownMenuTrigger
                  render={<Button size="icon-sm" variant="ghost" aria-label="More options" />}
                />
              }
            >
              <MoreHorizontalIcon />
            </TooltipTrigger>
            <TooltipContent>More options</TooltipContent>
          </Tooltip>
          <DropdownMenuContent align="end" className="min-w-48">
            <DropdownMenuActions actions={actions} />
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </>
  ) : undefined;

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
          avatar={
            message.webhook ? (
              <UserAvatar
                name={message.webhook.name}
                kind="bot"
                src={message.webhook.avatarUrl ?? undefined}
                className="size-8"
              />
            ) : (
              profile(
                <button
                  type="button"
                  aria-label={author ? `${author.name}’s profile` : 'Unknown member'}
                  className="block cursor-pointer rounded-md transition-opacity hover:opacity-85"
                />,
                author ? (
                  <MemberAvatar member={author} className="size-8" />
                ) : (
                  <UserAvatar name="?" kind="human" className="size-8" />
                ),
              )
            )
          }
          author={
            <span className="inline-flex max-w-full items-center gap-1">
              {message.webhook ? (
                <span className="truncate">{message.webhook.name}</span>
              ) : (
                profile(
                  <button
                    type="button"
                    aria-label={author?.name}
                    className="cursor-pointer truncate hover:underline"
                  />,
                  author?.name ?? 'Unknown',
                )
              )}
              {(message.webhook || author?.kind === 'bot') && <BotBadge />}
              {author && <StatusEmoji status={author.status} />}
            </span>
          }
          actions={toolbar}
          body={
            editing ? (
              <Composer
                className="my-1"
                variant="edit"
                placeholder="Edit message"
                workspace={workspace}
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
              <>
                {message.call ? (
                  <CallCard
                    call={message.call}
                    starterId={message.authorId}
                    viewerId={context.viewerId}
                    members={context.members}
                    direct={context.direct}
                  />
                ) : message.ui && message.authorId && isRenderable(message.ui) ? (
                  <BotUi
                    ui={message.ui}
                    botId={message.authorId}
                    workspaceId={context.workspaceId}
                    source={{ messageId: message.id }}
                    markdown={(text) => <MessageBody body={text} {...renderers} />}
                  />
                ) : (
                  message.body && <MessageBody body={message.body} {...renderers} />
                )}
                {message.app && message.authorId && (
                  <AppFrame
                    botId={message.authorId}
                    resourceUri={message.app.resourceUri}
                    source={{ messageId: message.id }}
                    toolInput={message.app.toolInput}
                    toolResult={message.app.toolResult}
                    title={`App from ${context.members.get(message.authorId)?.name ?? 'a bot'}`}
                  />
                )}
                {message.streaming && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Spinner className="size-3" />
                    Writing…
                  </span>
                )}
                {message.interrupted && (
                  <span className="text-xs text-muted-foreground">Stopped before finishing</span>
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
