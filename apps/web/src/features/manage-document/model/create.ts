import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import type { DocumentSummary } from '@/entities/document';
import type { Workspace } from '@/entities/workspace';
import { errorMessage, orpc } from '@/shared/api';

export function useCreateDocument(workspace: Workspace) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { mutate, isPending } = useMutation(
    orpc.documents.create.mutationOptions({
      onSuccess: (created) => {
        queryClient.setQueryData<DocumentSummary[]>(
          orpc.documents.list.queryKey({ input: { workspaceId: workspace.id } }),
          (documents) => documents && [...documents, created],
        );
        void navigate({
          to: '/$workspace/doc/$documentId',
          params: { workspace: workspace.slug, documentId: created.id },
        });
      },
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );
  const create = (parentId: string | null = null) => {
    if (!isPending) mutate({ workspaceId: workspace.id, parentId });
  };
  return create;
}
