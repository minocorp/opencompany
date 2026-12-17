import { cn } from '@opencompany/ui/lib/utils';
import { formatDueDate } from '@/shared/lib';
import type { Issue } from '../api/issues.ts';
import { isLate } from '../lib/due.ts';

export function DueDate({
  issue,
}: {
  issue: Pick<Issue, 'dueDate' | 'completedAt' | 'canceledAt'>;
}) {
  if (!issue.dueDate) return null;
  return (
    <span
      className={cn(
        'shrink-0 text-xs',
        isLate(issue) ? 'text-destructive' : 'text-muted-foreground',
      )}
    >
      {formatDueDate(issue.dueDate)}
    </span>
  );
}
