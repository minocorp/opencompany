import { useMutation, useQueryClient } from '@tanstack/react-query';
import { viewerQuery, type Viewer } from '../api/session.ts';
import { orpc, toastError } from '@/shared/api';

export function useProfile() {
  const queryClient = useQueryClient();
  const options = {
    onSuccess: (viewer: Viewer) => queryClient.setQueryData(viewerQuery().queryKey, viewer),
    onError: toastError,
  };
  return {
    update: useMutation(orpc.users.updateProfile.mutationOptions(options)),
    setAvatar: useMutation(orpc.users.setAvatar.mutationOptions(options)),
    removeAvatar: useMutation(orpc.users.removeAvatar.mutationOptions(options)),
  };
}
