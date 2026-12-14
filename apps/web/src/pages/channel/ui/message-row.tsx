import { useMutation, useQueryClient } from '@tanstack/react-query';
import { MessageSquareIcon, PencilIcon, RotateCwIcon, Trash2Icon, XIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { UserAvatar, type Member } from '@/entities/member';
import { MessageBody, MessageView, storeMessage, type Message } from '@/entities/message';
import { errorMessage, orpc } from '@/shared/api';
import type { Delivery } from '../lib/rows.ts';
import { Composer } from './composer.tsx';

export type RowContext = {
  viewerId: string;
  members: Map<string, Member>;
  canModerate: boolean;
  canPost: boolean;
  editingId: string | null;
  setEditingId: (id: string | null) => void;
  openThread?: ((messageId: string) => void) | undefined;
  retry: (message: Message) => void;
  discard: (message: Message) => void;
};

function Action({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button size="icon-sm" variant="ghost" aria-label={label} onClick={onClick} />}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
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
  const onError = (error: unknown) => toast.error(errorMessage(error));
  const edit = useMutation(
    orpc.messages.edit.mutationOptions({
      onSuccess: (updated) => storeMessage(queryClient, updated),
      onError,
    }),
  );
  const remove = useMutation(orpc.messages.delete.mutationOptions({ onError }));

  const author = message.authorId ? context.members.get(message.authorId) : undefined;
  const nameOf = (userId: string) => context.members.get(userId)?.name ?? 'unknown';
  const own = message.authorId === context.viewerId;
  const editing = context.editingId === message.id;
  const members = [...context.members.values()];

  const actions =
    delivery === 'sent' && !editing ? (
      <>
        {context.openThread && !message.threadId && context.canPost && (
          <Action label="Reply in thread" onClick={() => context.openThread!(message.id)}>
            <MessageSquareIcon />
          </Action>
        )}
        {own && context.canPost && (
          <Action label="Edit" onClick={() => context.setEditingId(message.id)}>
            <PencilIcon />
          </Action>
        )}
        {(own || context.canModerate) && (
          <Action label="Delete" onClick={() => remove.mutate({ messageId: message.id })}>
            <Trash2Icon />
          </Action>
        )}
      </>
    ) : delivery === 'failed' ? (
      <>
        <Action label="Retry" onClick={() => context.retry(message)}>
          <RotateCwIcon />
        </Action>
        <Action label="Discard" onClick={() => context.discard(message)}>
          <XIcon />
        </Action>
      </>
    ) : undefined;

  return (
    <MessageView
      message={message}
      compact={compact && !editing}
      state={delivery}
      avatar={
        <UserAvatar name={author?.name ?? '?'} kind={author?.kind ?? 'human'} className="size-8" />
      }
      author={author?.name ?? 'Unknown'}
      actions={actions}
      body={
        editing ? (
          <Composer
            className="my-1"
            placeholder="Edit message"
            members={members}
            initialBody={message.body}
            focusOnMount
            onCancel={() => context.setEditingId(null)}
            onSubmit={(body) => {
              context.setEditingId(null);
              if (body !== message.body) edit.mutate({ messageId: message.id, body });
            }}
          />
        ) : (
          <MessageBody
            body={message.body}
            mention={(userId) => (
              <span className="rounded bg-primary/10 px-0.5 font-medium text-primary">
                @{nameOf(userId)}
              </span>
            )}
          />
        )
      }
      footer={
        context.openThread && message.replyCount > 0 && !message.threadId ? (
          <button
            type="button"
            className="mt-1 text-xs font-medium text-primary hover:underline"
            onClick={() => context.openThread!(message.id)}
          >
            {message.replyCount} {message.replyCount === 1 ? 'reply' : 'replies'}
          </button>
        ) : undefined
      }
    />
  );
}
