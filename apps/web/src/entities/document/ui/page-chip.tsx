import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { chipClassName } from '@/shared/ui';
import { documentsQuery } from '../api/documents.ts';
import { documentTitle } from '../lib/tree.ts';
import { DocumentIcon } from './document-icon.tsx';

export function PageChip({
  workspace,
  documentId,
  fallback,
}: {
  workspace: { id: string; slug: string };
  documentId: string;
  fallback: ReactNode;
}) {
  const { data: documents = [] } = useQuery(documentsQuery(workspace.id));
  const document = documents.find(({ id }) => id === documentId);
  if (!document) return fallback;
  return (
    <Link
      to="/$workspace/doc/$documentId"
      params={{ workspace: workspace.slug, documentId }}
      className={chipClassName}
    >
      <DocumentIcon document={document} className="size-[1em] text-[1em]" />
      <span className="truncate">{documentTitle(document)}</span>
    </Link>
  );
}
