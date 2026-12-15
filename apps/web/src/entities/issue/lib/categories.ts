import type { StatusCategory } from '../api/issues.ts';

export const categoryGroups: { category: StatusCategory; title: string; color: string }[] = [
  { category: 'started', title: 'In progress', color: 'var(--status-progress)' },
  { category: 'unstarted', title: 'Todo', color: 'var(--status-todo)' },
  { category: 'backlog', title: 'Backlog', color: 'var(--status-backlog)' },
  { category: 'completed', title: 'Done', color: 'var(--status-done)' },
  { category: 'canceled', title: 'Canceled', color: 'var(--status-canceled)' },
];
