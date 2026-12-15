import { swallowNextClick } from '@/shared/lib';
import {
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { documentsQuery, type DocumentSummary } from '@/entities/document';
import { errorMessage, orpc } from '@/shared/api';
import { applyPlacement, placementFor, zoneAt, type DropZone } from './page-placement.ts';

export type DropTarget = { documentId: string; zone: DropZone };

export function usePageDrag(
  workspaceId: string,
  documents: DocumentSummary[],
  expanded: Set<string>,
  expand: (documentId: string) => void,
) {
  const queryClient = useQueryClient();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [target, setTarget] = useState<DropTarget | null>(null);
  const listKey = documentsQuery(workspaceId).queryKey;
  const move = useMutation(
    orpc.documents.update.mutationOptions({
      onError: (error) => toast.error(errorMessage(error)),
      onSettled: () => queryClient.invalidateQueries({ queryKey: listKey }),
    }),
  );

  const targetOf = (event: DragMoveEvent): DropTarget | null => {
    const { active, over } = event;
    const dragged = active.rect.current.translated;
    if (!over || !dragged || over.id === active.id) return null;
    const middle = dragged.top + dragged.height / 2;
    const zone = zoneAt((middle - over.rect.top) / over.rect.height);
    const documentId = String(over.id);
    return placementFor(documents, String(active.id), documentId, zone, expanded.has(documentId))
      ? { documentId, zone }
      : null;
  };

  const reset = () => {
    setDraggingId(null);
    setTarget(null);
  };

  return {
    draggingId,
    target,
    context: {
      sensors,
      onDragStart: (event: DragStartEvent) => setDraggingId(String(event.active.id)),
      onDragMove: (event: DragMoveEvent) => {
        const next = targetOf(event);
        if (next?.documentId !== target?.documentId || next?.zone !== target?.zone) setTarget(next);
      },
      onDragCancel: reset,
      onDragEnd: (event: DragEndEvent) => {
        swallowNextClick();
        const drop = targetOf(event);
        reset();
        if (!drop) return;
        const movingId = String(event.active.id);
        const placement = placementFor(
          documents,
          movingId,
          drop.documentId,
          drop.zone,
          expanded.has(drop.documentId),
        );
        if (!placement) return;
        if (placement.parentId) expand(placement.parentId);
        queryClient.setQueryData(listKey, (current) =>
          current ? applyPlacement(current, movingId, placement) : current,
        );
        move.mutate({
          documentId: movingId,
          parentId: placement.parentId,
          ...(placement.afterId !== undefined && { afterId: placement.afterId }),
        });
      },
    },
  };
}
