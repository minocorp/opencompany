import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { FilePlusIcon, FolderInputIcon, LinkIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@opencompany/ui/components/confirm-dialog';
import {
  descendantIds,
  documentLink,
  documentsQuery,
  type DocumentSummary,
  documentTitle,
  isDescendantOf,
} from '@/entities/document';
import type { Viewer } from '@/entities/session';
import { canManage, type Workspace } from '@/entities/workspace';
import { orpc, toastError } from '@/shared/api';
import { copyText } from '@/shared/lib';
import { menuActions } from '@/shared/ui';
import { useCreateDocument } from '../model/create.ts';
import { useUpdateDocument } from '../model/update.ts';
import { MoveDialog } from './move-dialog.tsx';

export function useDocumentActions(
  document: DocumentSummary,
  workspace: Workspace,
  viewer: Viewer,
  { activeId }: { activeId?: string | undefined } = {},
) {
  const navigate = useNavigate();
  const { data: documents = [] } = useQuery(documentsQuery(workspace.id));
  const create = useCreateDocument(workspace);
  const update = useUpdateDocument();
  const [dialog, setDialog] = useState<'move' | 'delete' | null>(null);
  const close = (open: boolean) => !open && setDialog(null);
  const remove = useMutation(
    orpc.documents.delete.mutationOptions({
      onSuccess: () => {
        toast.success(`Deleted ${documentTitle(document)}`);
        if (activeId && isDescendantOf(documents, activeId, document.id))
          void navigate({ to: '/$workspace', params: { workspace: workspace.slug } });
      },
      onError: toastError,
    }),
  );
  const subpages = descendantIds(documents, document.id).size - 1;

  const actions = menuActions(
    { label: 'Add subpage', icon: FilePlusIcon, onSelect: () => create(document.id) },
    {
      label: 'Copy link',
      icon: LinkIcon,
      onSelect: () => void copyText(documentLink(workspace.slug, document.id), 'Link copied'),
    },
    { label: 'Move to…', icon: FolderInputIcon, onSelect: () => setDialog('move') },
    canManage(workspace, document.creatorId, viewer.id) && {
      label: 'Delete',
      icon: Trash2Icon,
      destructive: true,
      onSelect: () => setDialog('delete'),
    },
  );

  const dialogs = (
    <>
      <MoveDialog
        document={document}
        documents={documents}
        open={dialog === 'move'}
        onOpenChange={close}
        onMove={(parentId) => update(document, { parentId })}
      />
      <ConfirmDialog
        open={dialog === 'delete'}
        onOpenChange={close}
        title={`Delete ${documentTitle(document)}?`}
        description={
          subpages > 0
            ? `This page, its ${subpages === 1 ? 'subpage' : `${subpages} subpages`} and their comments are removed for everyone.`
            : 'The page and its comments are removed for everyone.'
        }
        confirm="Delete"
        onConfirm={() => remove.mutateAsync({ documentId: document.id })}
      />
    </>
  );
  return { actions, dialogs };
}
