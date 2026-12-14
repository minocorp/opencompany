import type { DocumentSummary } from '@/entities/document';

export type DropZone = 'before' | 'inside' | 'after';

export type Placement = { parentId: string | null; afterId: string | null | undefined };

const edge = 0.25;

export function zoneAt(ratio: number): DropZone {
  if (ratio < edge) return 'before';
  if (ratio > 1 - edge) return 'after';
  return 'inside';
}

function isWithin(documents: DocumentSummary[], documentId: string, ancestorId: string) {
  const byId = new Map(documents.map((document) => [document.id, document]));
  for (let current = byId.get(documentId); current;) {
    if (current.id === ancestorId) return true;
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return false;
}

export function placementFor(
  documents: DocumentSummary[],
  movingId: string,
  targetId: string,
  zone: DropZone,
  targetOpen: boolean,
): Placement | null {
  if (isWithin(documents, targetId, movingId)) return null;
  const target = documents.find(({ id }) => id === targetId);
  if (!target) return null;
  const siblings = documents.filter(
    (document) => document.parentId === target.parentId && document.id !== movingId,
  );
  const hasChildren = documents.some(
    (document) => document.parentId === target.id && document.id !== movingId,
  );
  if (zone === 'inside') return { parentId: target.id, afterId: undefined };
  if (zone === 'after' && targetOpen && hasChildren) return { parentId: target.id, afterId: null };
  if (zone === 'after') return { parentId: target.parentId, afterId: target.id };
  const index = siblings.findIndex(({ id }) => id === target.id);
  return { parentId: target.parentId, afterId: siblings[index - 1]?.id ?? null };
}

export function applyPlacement(
  documents: DocumentSummary[],
  movingId: string,
  { parentId, afterId }: Placement,
) {
  const moving = documents.find(({ id }) => id === movingId);
  if (!moving) return documents;
  const rest = documents.filter(({ id }) => id !== movingId);
  const moved = { ...moving, parentId };
  const siblings = rest.filter((document) => document.parentId === parentId);
  const anchor =
    afterId === undefined
      ? siblings.at(-1)
      : afterId === null
        ? undefined
        : rest.find(({ id }) => id === afterId);
  if (anchor) {
    const index = rest.indexOf(anchor);
    return [...rest.slice(0, index + 1), moved, ...rest.slice(index + 1)];
  }
  const first = siblings[0];
  if (!first) return [...rest, moved];
  const index = rest.indexOf(first);
  return [...rest.slice(0, index), moved, ...rest.slice(index)];
}
