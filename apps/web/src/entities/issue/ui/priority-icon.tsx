import { OctagonAlertIcon } from 'lucide-react';
import { cn } from '@opencompany/ui/lib/utils';
import { priorityLabel } from '../lib/priority.ts';

const bars = [4, 7, 10];

export function PriorityIcon({
  priority,
  decorative = false,
  className,
}: {
  priority: number;
  decorative?: boolean;
  className?: string;
}) {
  const accessibility = decorative
    ? { 'aria-hidden': true }
    : { role: 'img', 'aria-label': priorityLabel(priority) };
  if (priority === 1)
    return (
      <OctagonAlertIcon
        {...accessibility}
        className={cn('size-4 shrink-0 text-destructive', className)}
      />
    );
  return (
    <svg
      viewBox="0 0 16 16"
      {...accessibility}
      className={cn('size-4 shrink-0 text-muted-foreground', className)}
    >
      {priority === 0
        ? [3, 7, 11].map((x) => (
            <rect
              key={x}
              x={x - 1}
              y={7.25}
              width={2.5}
              height={1.5}
              rx={0.5}
              fill="currentColor"
            />
          ))
        : bars.map((height, index) => (
            <rect
              key={height}
              x={2 + index * 4.5}
              y={13 - height}
              width={3}
              height={height}
              rx={0.75}
              fill="currentColor"
              className={index < 5 - priority ? 'text-foreground/80' : 'text-muted-foreground/30'}
            />
          ))}
    </svg>
  );
}
