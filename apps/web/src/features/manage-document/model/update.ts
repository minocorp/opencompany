import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { DocumentSummary } from '@/entities/document';
import { errorMessage, orpc, type Inputs } from '@/shared/api';

type DocumentChanges = Omit<Inputs['documents']['update'], 'documentId' | 'afterId'>;

export function useUpdateDocument() {
  const queryClient = useQueryClient();
  const { mutate } = useMutation(
    orpc.documents.update.mutationOptions({
      onMutate: async ({ documentId, title, icon }) => {
        await queryClient.cancelQueries({ queryKey: orpc.documents.list.key() });
        queryClient.setQueriesData<DocumentSummary[]>(
          { queryKey: orpc.documents.list.key() },
          (documents) =>
            documents?.map((document) =>
              document.id === documentId
                ? {
                    ...document,
                    ...(title !== undefined && { title }),
                    ...(icon !== undefined && { icon }),
                  }
                : document,
            ),
        );
      },
      onError: (error) => toast.error(errorMessage(error)),
      onSettled: () => queryClient.invalidateQueries({ queryKey: orpc.documents.list.key() }),
    }),
  );
  return (
    document: Pick<DocumentSummary, 'id'>,
    changes: DocumentChanges & { afterId?: string | null },
  ) => mutate({ documentId: document.id, ...changes });
}
