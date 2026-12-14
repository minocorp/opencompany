import { useMutation } from '@tanstack/react-query';
import {
  CircleDotIcon,
  CopyIcon,
  LinkIcon,
  MailIcon,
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
import { useBotActions } from '@/features/bot-ui';
import { openCreateIssue } from '@/features/create-issue';
import { errorMessage, orpc } from '@/shared/api';
import { copyText } from '@/shared/lib';
import { menuActions, type MenuAction } from '@/shared/ui';
import type { Delivery } from '../lib/rows.ts';
import type { RowContext } from './message-row.tsx';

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
  const [confirming, setConfirming] = useState(false);
  const remove = useMutation(
    orpc.messages.delete.mutationOptions({
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );

  const own = message.authorId === context.viewerId;
  const sent = delivery === 'sent';
  const nameOf = (userId: string) => context.members.get(userId)?.name ?? 'unknown';
  const canDelete = sent && (own || context.canModerate);
  const canEdit = sent && own && context.canPost;
  const canReply =
    sent &&
    Boolean(context.openThread) &&
    (!message.threadId || message.alsoInChannel) &&
    context.canPost;
  const deleteNow = () => remove.mutate({ messageId: message.id });
  const botActions = useBotActions(
    context.workspaceId,
    'message_action',
    { messageId: message.id },
    message.channelId,
  );

  const actions: MenuAction[] =
    delivery === 'failed'
      ? menuActions(
          { label: 'Retry', icon: RotateCwIcon, onSelect: () => context.retry(message) },
          {
            label: 'Discard',
            icon: XIcon,
            destructive: true,
            onSelect: () => context.discard(message),
          },
        )
      : sent
        ? menuActions(
            canReply && {
              label: 'Reply in thread',
              icon: MessageSquareIcon,
              onSelect: () => context.openThread!(message),
            },
            Boolean(context.markUnread && (!message.threadId || message.alsoInChannel)) && {
              label: 'Mark unread',
              icon: MailIcon,
              onSelect: () => context.markUnread!(message),
            },
            canEdit && {
              label: 'Edit message',
              icon: PencilIcon,
              onSelect: () => context.setEditingId(message.id),
            },
            message.body !== '' && {
              label: 'Copy text',
              icon: CopyIcon,
              onSelect: () => void copyText(plainText(message.body, nameOf)),
            },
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
            ...botActions,
            canDelete && {
              label: 'Delete message',
              icon: Trash2Icon,
              destructive: true,
              onSelect: () => setConfirming(true),
            },
          )
        : [];

  const dialogs = (
    <ConfirmDialog
      open={confirming}
      onOpenChange={setConfirming}
      title="Delete message?"
      description={
        message.replyCount > 0
          ? 'The message is removed for everyone. Its replies stay in the thread.'
          : 'The message is removed for everyone.'
      }
      confirm="Delete"
      onConfirm={deleteNow}
    />
  );

  return { actions, dialogs, canDelete, canEdit, canReply, deleteNow };
}
