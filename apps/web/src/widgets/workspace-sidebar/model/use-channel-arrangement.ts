import { swallowNextClick } from '@/shared/lib';
import {
  closestCenter,
  pointerWithin,
  PointerSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import { arrayMove } from '@dnd-kit/sortable';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import type { Category, Channel } from '@/entities/channel';
import { errorMessage, orpc } from '@/shared/api';
import { arrange, containerOf, uncategorized, type Arrangement } from './arrangement.ts';

const categoryPrefix = 'category:';
const containerPrefix = 'container:';

export const categoryDragId = (categoryId: string) => `${categoryPrefix}${categoryId}`;
export const containerDragId = (key: string) => `${containerPrefix}${key}`;

const isCategory = (id: UniqueIdentifier) => String(id).startsWith(categoryPrefix);
const isContainer = (id: UniqueIdentifier) => String(id).startsWith(containerPrefix);
const unprefix = (id: UniqueIdentifier) => String(id).replace(/^(category|container):/, '');

const collisions: CollisionDetection = (args) => {
  if (isCategory(args.active.id)) {
    return closestCenter({
      ...args,
      droppableContainers: args.droppableContainers.filter(({ id }) => isCategory(id)),
    });
  }
  const channels = args.droppableContainers.filter(({ id }) => !isCategory(id) && !isContainer(id));
  const containers = args.droppableContainers.filter(({ id }) => isContainer(id));
  const overChannel = pointerWithin({ ...args, droppableContainers: channels });
  if (overChannel.length > 0) return overChannel;
  const overContainer = pointerWithin({ ...args, droppableContainers: containers });
  if (overContainer.length > 0) return overContainer;
  return closestCenter({ ...args, droppableContainers: [...channels, ...containers] });
};

export function useChannelArrangement(
  workspaceId: string,
  categories: Category[],
  rooms: Channel[],
) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Arrangement | null>(null);
  const arrangement = draft ?? arrange(categories, rooms);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const settle = {
    onError: (error: unknown) => toast.error(errorMessage(error)),
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: orpc.channels.list.key() }),
        queryClient.invalidateQueries({ queryKey: orpc.categories.list.key() }),
      ]);
      setDraft(null);
    },
  };
  const moveChannel = useMutation(orpc.channels.move.mutationOptions(settle));
  const moveCategory = useMutation(orpc.categories.move.mutationOptions(settle));

  const locate = (current: Arrangement, id: UniqueIdentifier) =>
    isContainer(id) ? unprefix(id) : containerOf(current, String(id));

  const onDragStart = () => setDraft(arrangement);

  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over || isCategory(active.id)) return;
    setDraft((current) => {
      if (!current) return current;
      const from = locate(current, active.id);
      const to = locate(current, over.id);
      if (!from || !to || from === to) return current;
      const target = current.channels[to]!;
      const index = isContainer(over.id) ? target.length : target.indexOf(String(over.id));
      return {
        ...current,
        channels: {
          ...current.channels,
          [from]: current.channels[from]!.filter((id) => id !== active.id),
          [to]: target.toSpliced(index < 0 ? target.length : index, 0, String(active.id)),
        },
      };
    });
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    swallowNextClick();
    const current = draft;
    if (!current || !over) return setDraft(null);
    const original = arrange(categories, rooms);

    if (isCategory(active.id)) {
      const from = current.categoryIds.indexOf(unprefix(active.id));
      const to = current.categoryIds.indexOf(unprefix(over.id));
      if (from === to || to < 0) return setDraft(null);
      const categoryIds = arrayMove(current.categoryIds, from, to);
      setDraft({ ...current, categoryIds });
      return moveCategory.mutate({
        categoryId: unprefix(active.id),
        afterId: categoryIds[to - 1] ?? null,
      });
    }

    const channelId = String(active.id);
    const key = locate(current, channelId);
    if (!key) return setDraft(null);
    const list = current.channels[key]!;
    const overIndex = isContainer(over.id) ? list.length - 1 : list.indexOf(String(over.id));
    const ordered = overIndex >= 0 ? arrayMove(list, list.indexOf(channelId), overIndex) : list;
    const unchanged =
      containerOf(original, channelId) === key && original.channels[key]!.join() === ordered.join();
    if (unchanged) return setDraft(null);

    setDraft({ ...current, channels: { ...current.channels, [key]: ordered } });
    const index = ordered.indexOf(channelId);
    moveChannel.mutate({
      channelId,
      categoryId: key === uncategorized ? null : key,
      afterId: ordered[index - 1] ?? null,
    });
  };

  return {
    arrangement,
    context: {
      sensors,
      collisionDetection: collisions,
      onDragStart,
      onDragOver,
      onDragEnd,
      onDragCancel: () => setDraft(null),
    },
  };
}
