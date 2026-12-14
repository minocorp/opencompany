import { useQuery } from '@tanstack/react-query';
import { documentsQuery } from '../api/documents.ts';
import { documentTitle } from '../lib/tree.ts';

export function useDocumentPlace(workspaceId: string) {
  const { data: documents = [] } = useQuery(documentsQuery(workspaceId));
  return (channel: { kind: string; name: string | null }) => {
    if (channel.kind !== 'document') return undefined;
    const document = documents.find(({ id }) => id === channel.name);
    return document ? documentTitle(document) : 'Page';
  };
}
