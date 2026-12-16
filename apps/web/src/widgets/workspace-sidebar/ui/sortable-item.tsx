import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@opencompany/ui/lib/utils';

export type ItemProps = ComponentProps<'li'>;

export function SortableItem({
  id,
  disabled = false,
  children,
}: {
  id: string;
  disabled?: boolean;
  children: (itemProps: ItemProps) => ReactNode;
}) {
  const { setNodeRef, transform, transition, listeners, isDragging } = useSortable({
    id,
    disabled,
  });
  return children({
    ref: setNodeRef,
    style: { transform: CSS.Translate.toString(transform), transition },
    className: cn(isDragging && 'z-10 opacity-60'),
    ...listeners,
  });
}
