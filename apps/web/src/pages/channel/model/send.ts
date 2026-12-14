import {
  useMutation,
  useMutationState,
  useQueryClient,
  type Mutation,
} from '@tanstack/react-query';
import { mentionedIds, storeMessage, type Message } from '@/entities/message';
import { orpc, type Inputs } from '@/shared/api';
import { uuidv7 } from '@/shared/lib';

type Draft = Inputs['messages']['send'];

export type Outgoing = { message: Message; state: 'pending' | 'failed'; draft: Draft };

const sendKey = orpc.messages.send.mutationKey();

export function useSendMessage() {
  const queryClient = useQueryClient();
  const { mutate } = useMutation(
    orpc.messages.send.mutationOptions({
      retry: 2,
      onSuccess: (message) => storeMessage(queryClient, message),
    }),
  );

  function forget(id: string) {
    const cache = queryClient.getMutationCache();
    for (const mutation of cache.findAll({ mutationKey: sendKey })) {
      if ((mutation.state.variables as Draft | undefined)?.id === id) cache.remove(mutation);
    }
  }

  return {
    send: (channelId: string, threadId: string | null, body: string) =>
      mutate({ id: uuidv7(), channelId, body, ...(threadId ? { threadId } : {}) }),
    retry: (draft: Draft) => {
      forget(draft.id!);
      mutate(draft);
    },
    discard: (draft: Draft) => forget(draft.id!),
  };
}

export function useOutgoing(channelId: string, threadId: string | null, authorId: string) {
  return useMutationState({
    filters: {
      mutationKey: sendKey,
      predicate: (mutation: Mutation) => {
        const draft = mutation.state.variables as Draft | undefined;
        return (
          mutation.state.status !== 'success' &&
          draft?.channelId === channelId &&
          (draft.threadId ?? null) === threadId
        );
      },
    },
    select: (mutation): Outgoing => {
      const draft = mutation.state.variables as Draft;
      return {
        draft,
        state: mutation.state.status === 'error' ? 'failed' : 'pending',
        message: {
          id: draft.id!,
          channelId: draft.channelId,
          threadId: draft.threadId ?? null,
          authorId,
          body: draft.body,
          replyCount: 0,
          mentions: mentionedIds(draft.body),
          editedAt: null,
          deletedAt: null,
          createdAt: new Date(mutation.state.submittedAt),
        },
      };
    },
  });
}
