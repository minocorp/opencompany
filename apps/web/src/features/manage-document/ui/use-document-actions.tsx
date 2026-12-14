import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { FilePlusIcon, FolderInputIcon, LinkIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@opencompany/ui/components/confirm-dialog';
import { documentsQuery, documentTitle, type DocumentSummary } from '@/entities/document';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { errorMessage, orpc } from '@/shared/api';
import { copyText } from '@/shared/lib';
import { menuActions } from '@/shared/ui';
import { useCreateDocument } from '../model/create.ts';
import { useUpdateDocument } from '../model/update.ts';
import { MoveDialog } from './move-dialog.tsx';

const documentLink = (workspaceSlug: string, documentId: string) =>
  `${location.origin}/${workspaceSlug}/doc/${documentId}`;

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
        if (activeId && isInside(documents, activeId, document.id))
          void navigate({ to: '/$workspace', params: { workspace: workspace.slug } });
      },
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );
  const subpages = countSubpages(documents, document.id);

  const actions = menuActions(
    { label: 'Add subpage', icon: FilePlusIcon, onSelect: () => create(document.id) },
    {
      label: 'Copy link',
      icon: LinkIcon,
      onSelect: () => void copyText(documentLink(workspace.slug, document.id), 'Link copied'),
    },
    { label: 'Move to…', icon: FolderInputIcon, onSelect: () => setDialog('move') },
    (document.creatorId === viewer.id || workspace.role !== 'member') && {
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
        onConfirm={() => remove.mutate({ documentId: document.id })}
      />
    </>
  );
  return { actions, dialogs };
}

function isInside(documents: DocumentSummary[], documentId: string, ancestorId: string) {
  const byId = new Map(documents.map((document) => [document.id, document]));
  for (let current = byId.get(documentId); current;) {
    if (current.id === ancestorId) return true;
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return false;
}

function countSubpages(documents: DocumentSummary[], documentId: string): number {
  const children = documents.filter((document) => document.parentId === documentId);
  return children.reduce((total, child) => total + 1 + countSubpages(documents, child.id), 0);
}
