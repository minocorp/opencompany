import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import type { DocumentSummary } from '@/entities/document';
import { orpc, toastError, type Inputs } from '@/shared/api';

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
      onError: toastError,
      onSettled: () => queryClient.invalidateQueries({ queryKey: orpc.documents.list.key() }),
    }),
  );
  return useCallback(
    (
      document: Pick<DocumentSummary, 'id'>,
      changes: DocumentChanges & { afterId?: string | null },
    ) => mutate({ documentId: document.id, ...changes }),
    [mutate],
  );
}
