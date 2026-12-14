import { useMutation } from '@tanstack/react-query';
import {
  CircleDotIcon,
  CopyIcon,
  LinkIcon,
  MessageSquareIcon,
  PencilIcon,
  RotateCwIcon,
  Trash2Icon,
  XIcon,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@opencompany/ui/components/confirm-dialog';
import { messageLink, plainText, type Message } from '@/entities/message';
import { openCreateIssue } from '@/features/create-issue';
import { errorMessage, orpc } from '@/shared/api';
import { copyText } from '@/shared/lib';
import { menuActions, type MenuAction } from '@/shared/ui';
import type { Delivery } from '../lib/rows.ts';
import type { RowContext } from './message-row.tsx';

export type MessageAction = MenuAction & { inToolbar?: boolean };

function issueFrom(message: Message, nameOf: (userId: string) => string, workspaceSlug: string) {
  const text = plainText(message.body, nameOf).trim();
  const firstLine =
    text
      .split('\n')[0]
      ?.replaceAll(/[*_~`#>]/g, '')
      .trim() ?? '';
  const author = message.authorId ? nameOf(message.authorId) : 'someone';
  const quote = text
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n');
  return {
    title: firstLine.length > 120 ? `${firstLine.slice(0, 120)}…` : firstLine,
    description: `${quote}\n\nFrom [a message by ${author}](${messageLink(workspaceSlug, message)})`,
  };
}

export function useMessageActions(message: Message, delivery: Delivery, context: RowContext) {
  const [deleting, setDeleting] = useState(false);
  const remove = useMutation(
    orpc.messages.delete.mutationOptions({
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );

  const own = message.authorId === context.viewerId;
  const nameOf = (userId: string) => context.members.get(userId)?.name ?? 'unknown';
  const copyBody = message.body !== '' && {
    label: 'Copy text',
    icon: CopyIcon,
    onSelect: () => void copyText(plainText(message.body, nameOf)),
  };

  const actions: MessageAction[] =
    delivery === 'failed'
      ? menuActions<MessageAction>(
          {
            label: 'Retry',
            icon: RotateCwIcon,
            inToolbar: true,
            onSelect: () => context.retry(message),
          },
          copyBody,
          {
            label: 'Discard',
            icon: XIcon,
            inToolbar: true,
            destructive: true,
            onSelect: () => context.discard(message),
          },
        )
      : delivery === 'sent'
        ? menuActions<MessageAction>(
            Boolean(context.openThread && !message.threadId && context.canPost) && {
              label: 'Reply in thread',
              icon: MessageSquareIcon,
              inToolbar: true,
              onSelect: () => context.openThread!(message.id),
            },
            copyBody,
            {
              label: 'Copy link',
              icon: LinkIcon,
              onSelect: () =>
                void copyText(messageLink(context.workspaceSlug, message), 'Link copied'),
            },
            {
              label: 'Create issue',
              icon: CircleDotIcon,
              onSelect: () => openCreateIssue(issueFrom(message, nameOf, context.workspaceSlug)),
            },
            own &&
              context.canPost && {
                label: 'Edit',
                icon: PencilIcon,
                inToolbar: true,
                onSelect: () => context.setEditingId(message.id),
              },
            (own || context.canModerate) && {
              label: 'Delete',
              icon: Trash2Icon,
              inToolbar: true,
              destructive: true,
              onSelect: () => setDeleting(true),
            },
          )
        : [];

  const dialogs = (
    <ConfirmDialog
      open={deleting}
      onOpenChange={setDeleting}
      title="Delete message?"
      description={
        message.replyCount > 0
          ? 'The message is removed for everyone. Its replies stay in the thread.'
          : 'The message is removed for everyone.'
      }
      confirm="Delete"
      onConfirm={() => remove.mutate({ messageId: message.id })}
    />
  );

  return { actions, dialogs };
}
