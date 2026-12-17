import { isOverdue } from '@/shared/lib';
import type { Issue } from '../api/issues.ts';

type Dated = Pick<Issue, 'dueDate' | 'completedAt' | 'canceledAt'>;

export const isFinished = ({
  completedAt,
  canceledAt,
}: Pick<Dated, 'completedAt' | 'canceledAt'>) => completedAt !== null || canceledAt !== null;

/** Past its due date and still open. */
export const isLate = (issue: Dated) =>
  issue.dueDate !== null && !isFinished(issue) && isOverdue(issue.dueDate);
