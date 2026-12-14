import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { viewerQuery, type Viewer } from '@/entities/session';
import { errorMessage, orpc } from '@/shared/api';

export function useProfile() {
  const queryClient = useQueryClient();
  const options = {
    onSuccess: (viewer: Viewer) => queryClient.setQueryData(viewerQuery().queryKey, viewer),
    onError: (error: unknown) => toast.error(errorMessage(error)),
  };
  return {
    update: useMutation(orpc.users.updateProfile.mutationOptions(options)),
    setAvatar: useMutation(orpc.users.setAvatar.mutationOptions(options)),
    removeAvatar: useMutation(orpc.users.removeAvatar.mutationOptions(options)),
  };
}
