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
import { ConfirmDialog } from '@opencompany/ui/components/confirm-dialog';
import { nameLookup, unknownPerson } from '@/entities/member';
import { messageLink, plainText, type Message } from '@/entities/message';
import { useBotActions } from '@/features/bot-ui';
import { openCreateIssue } from '@/features/create-issue';
import { orpc, toastError } from '@/shared/api';
import { copyText } from '@/shared/lib';
import { menuActions, type MenuAction } from '@/shared/ui';
import { issueDraft } from '../lib/issue-draft.ts';
import type { Delivery } from '../lib/rows.ts';
import type { RowContext } from './message-row.tsx';

export function useMessageActions(message: Message, delivery: Delivery, context: RowContext) {
  const [confirming, setConfirming] = useState(false);
  const remove = useMutation(
    orpc.messages.delete.mutationOptions({
      onError: toastError,
    }),
  );

  const own = message.authorId === context.viewerId;
  const sent = delivery === 'sent';
  const nameOf = nameLookup(context.members);
  const canDelete = sent && (own || context.canModerate);
  const canEdit = sent && own && context.canPost;
  const canReply =
    sent &&
    Boolean(context.openThread) &&
    (!message.threadId || message.alsoInChannel) &&
    context.canPost;
  const deleteNow = () => remove.mutate({ messageId: message.id });
  const botActions = useBotActions(
    context.workspace.id,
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
                void copyText(messageLink(context.workspace.slug, message), 'Link copied'),
            },
            {
              label: 'Create issue',
              icon: CircleDotIcon,
              onSelect: () =>
                openCreateIssue(
                  issueDraft({
                    text: plainText(message.body, nameOf),
                    author: message.authorId ? nameOf(message.authorId) : unknownPerson,
                    link: messageLink(context.workspace.slug, message),
                  }),
                ),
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
