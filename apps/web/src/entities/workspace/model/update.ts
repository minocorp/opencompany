import { useMutation, useQueryClient } from '@tanstack/react-query';
import { orpc, toastError } from '@/shared/api';
import { workspacesQuery, type Workspace } from '../api/workspaces.ts';

export function useUpdateWorkspace() {
  const queryClient = useQueryClient();
  const options = {
    onSuccess: (updated: Workspace) =>
      queryClient.setQueryData(workspacesQuery().queryKey, (current) =>
        current?.map((item) => (item.id === updated.id ? updated : item)),
      ),
    onError: toastError,
  };
  return {
    update: useMutation(orpc.workspaces.update.mutationOptions(options)),
    setLogo: useMutation(orpc.workspaces.setLogo.mutationOptions(options)),
    removeLogo: useMutation(orpc.workspaces.removeLogo.mutationOptions(options)),
  };
}
