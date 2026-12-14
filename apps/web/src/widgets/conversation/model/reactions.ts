import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { storeMessage, type Message } from '@/entities/message';
import { errorMessage, orpc } from '@/shared/api';

export function reactedBy(message: Message, emoji: string, userId: string) {
  return message.reactions.some(
    (reaction) => reaction.emoji === emoji && reaction.userIds.includes(userId),
  );
}

function withReaction(message: Message, emoji: string, userId: string, on: boolean): Message {
  const exists = message.reactions.some((reaction) => reaction.emoji === emoji);
  const reactions = exists
    ? message.reactions.map((reaction) =>
        reaction.emoji === emoji
          ? {
              ...reaction,
              userIds: on
                ? [...reaction.userIds, userId]
                : reaction.userIds.filter((id) => id !== userId),
            }
          : reaction,
      )
    : [...message.reactions, { emoji, userIds: [userId] }];
  return { ...message, reactions: reactions.filter((reaction) => reaction.userIds.length > 0) };
}

export function useToggleReaction(viewerId: string) {
  const queryClient = useQueryClient();
  const settle = {
    onSuccess: (message: Message) => storeMessage(queryClient, message),
  };
  const add = useMutation(orpc.reactions.add.mutationOptions(settle));
  const remove = useMutation(orpc.reactions.remove.mutationOptions(settle));

  return (message: Message, emoji: string) => {
    const on = !reactedBy(message, emoji, viewerId);
    storeMessage(queryClient, withReaction(message, emoji, viewerId, on));
    (on ? add : remove).mutate(
      { messageId: message.id, emoji },
      {
        onError: (error) => {
          storeMessage(queryClient, message);
          toast.error(errorMessage(error));
        },
      },
    );
  };
}
