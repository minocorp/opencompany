import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { errorMessage } from '@/shared/api';
import { disablePush, enablePush, pushState } from './push.ts';

const queryKey = ['push-notifications'];

export function usePushNotifications() {
  const queryClient = useQueryClient();
  const state = useQuery({ queryKey, queryFn: pushState });
  const toggle = useMutation({
    mutationFn: (on: boolean) => (on ? enablePush() : disablePush()),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
    onError: (error) => toast.error(errorMessage(error)),
  });
  return {
    state: state.data,
    pending: toggle.isPending,
    setEnabled: (on: boolean) => toggle.mutate(on),
  };
}
