import {
  CircleCheckIcon,
  CircleDashedIcon,
  CircleDotIcon,
  CircleIcon,
  CircleXIcon,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@opencompany/ui/lib/utils';
import type { IssueStatus, StatusCategory } from '../api/issues.ts';

const icons: Record<StatusCategory, LucideIcon> = {
  backlog: CircleDashedIcon,
  unstarted: CircleIcon,
  started: CircleDotIcon,
  completed: CircleCheckIcon,
  canceled: CircleXIcon,
};

export function StatusIcon({
  status,
  className,
}: {
  status: Pick<IssueStatus, 'category' | 'color'>;
  className?: string;
}) {
  const Icon = icons[status.category];
  return (
    <Icon
      aria-hidden
      className={cn('size-4 shrink-0', className)}
      style={{ color: status.color }}
    />
  );
}
