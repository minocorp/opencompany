import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { client, errorMessage } from '@/shared/api';

export function useBotSeat(callId: string, botId: string, name: string) {
  const update = useMutation({
    mutationFn: (change: { listening?: boolean; muted?: boolean }) =>
      client.calls.updateBot({ callId, botId, ...change }),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const remove = useMutation({
    mutationFn: () => client.calls.removeBot({ callId, botId }),
    onSuccess: () => toast(`${name} left the call`),
    onError: (error) => toast.error(errorMessage(error)),
  });
  return {
    setListening: (listening: boolean) => update.mutate({ listening }),
    setMuted: (muted: boolean) => update.mutate({ muted }),
    remove: () => remove.mutate(),
  };
}

const invitationMessages = {
  accepted: (name: string) => `${name} is joining`,
  declined: (name: string) => `${name} can't join right now`,
  unavailable: (name: string) => `${name} didn't answer. It may be offline.`,
};

export function useInviteBot(callId: string) {
  return useMutation({
    mutationFn: async ({ botId, name }: { botId: string; name: string }) => {
      const { status } = await client.calls.inviteBot({ callId, botId });
      return { status, name };
    },
    onSuccess: ({ status, name }) =>
      status === 'accepted'
        ? toast.success(invitationMessages.accepted(name))
        : toast(invitationMessages[status](name)),
    onError: (error) => toast.error(errorMessage(error)),
  });
}
