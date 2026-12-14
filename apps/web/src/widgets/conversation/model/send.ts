import {
  useMutation,
  useMutationState,
  useQueryClient,
  type Mutation,
} from '@tanstack/react-query';
import { mentionedIds, storeMessage, type Attachment, type Message } from '@/entities/message';
import { client, orpc, type Inputs } from '@/shared/api';
import { uuidv7 } from '@/shared/lib';

type Draft = Inputs['messages']['send'] & { id: string };

type Sending = { draft: Draft; attachments: Attachment[] };

export type Outgoing = { message: Message; state: 'pending' | 'failed'; sending: Sending };

const sendKey = orpc.messages.send.mutationKey();

export function useSendMessage() {
  const queryClient = useQueryClient();
  const { mutate } = useMutation({
    mutationKey: sendKey,
    mutationFn: ({ draft }: Sending) => client.messages.send(draft),
    retry: 2,
    onSuccess: (message) => storeMessage(queryClient, message),
  });

  function forget(id: string) {
    const cache = queryClient.getMutationCache();
    for (const mutation of cache.findAll({ mutationKey: sendKey })) {
      if ((mutation.state.variables as Sending | undefined)?.draft.id === id)
        cache.remove(mutation);
    }
  }

  return {
    send: (
      channelId: string,
      threadId: string | null,
      body: string,
      attachments: Attachment[],
      alsoInChannel = false,
    ) =>
      mutate({
        draft: {
          id: uuidv7(),
          channelId,
          body,
          fileIds: attachments.map(({ id }) => id),
          ...(threadId ? { threadId } : {}),
          ...(threadId && alsoInChannel && { alsoInChannel }),
        },
        attachments,
      }),
    retry: (sending: Sending) => {
      forget(sending.draft.id);
      mutate(sending);
    },
    discard: (sending: Sending) => forget(sending.draft.id),
  };
}

export function useOutgoing(channelId: string, threadId: string | null, authorId: string) {
  return useMutationState({
    filters: {
      mutationKey: sendKey,
      predicate: (mutation: Mutation) => {
        const draft = (mutation.state.variables as Sending | undefined)?.draft;
        return (
          mutation.state.status !== 'success' &&
          draft?.channelId === channelId &&
          (draft.threadId ?? null) === threadId
        );
      },
    },
    select: (mutation): Outgoing => {
      const sending = mutation.state.variables as Sending;
      const body = sending.draft.body ?? '';
      return {
        sending,
        state: mutation.state.status === 'error' ? 'failed' : 'pending',
        message: {
          id: sending.draft.id,
          channelId: sending.draft.channelId,
          threadId: sending.draft.threadId ?? null,
          alsoInChannel: sending.draft.alsoInChannel ?? false,
          threadPreview: null,
          authorId,
          call: null,
          body,
          replyCount: 0,
          lastReplyAt: null,
          replierIds: [],
          webhook: null,
          toolUse: null,
          runId: null,
          ui: null,
          app: null,
          streaming: false,
          interrupted: false,
          mentions: mentionedIds(body),
          attachments: sending.attachments,
          reactions: [],
          editedAt: null,
          deletedAt: null,
          createdAt: new Date(mutation.state.submittedAt),
        },
      };
    },
  });
}
