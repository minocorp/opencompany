import type { DocumentSummary } from '../api/documents.ts';

export type DocumentNode = DocumentSummary & { children: DocumentNode[] };

export function buildTree(documents: DocumentSummary[]): DocumentNode[] {
  const nodes = new Map(
    documents.map((document) => [document.id, { ...document, children: [] as DocumentNode[] }]),
  );
  const roots: DocumentNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.parentId ? nodes.get(node.parentId) : undefined;
    (parent ? parent.children : roots).push(node);
  }
  return roots;
}

export function ancestorsOf(documents: DocumentSummary[], documentId: string) {
  const byId = new Map(documents.map((document) => [document.id, document]));
  const chain: DocumentSummary[] = [];
  for (let current = byId.get(documentId); current?.parentId;) {
    current = byId.get(current.parentId);
    if (current) chain.unshift(current);
  }
  return chain;
}

export const documentTitle = (document: Pick<DocumentSummary, 'title'>) =>
  document.title.trim() || 'Untitled';
