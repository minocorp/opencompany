import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toastError } from '@/shared/api';
import { pushState, setNotifications } from './push.ts';

export const queryKey = ['push-notifications'];

export function usePushNotifications() {
  const queryClient = useQueryClient();
  const state = useQuery({ queryKey, queryFn: pushState });
  const toggle = useMutation({
    mutationFn: setNotifications,
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
    onError: toastError,
  });
  return {
    state: state.data,
    pending: toggle.isPending,
    setEnabled: (on: boolean) => toggle.mutate(on),
  };
}
