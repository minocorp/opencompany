import type { StatusCategory } from '../api/issues.ts';

export const categoryGroups: { category: StatusCategory; title: string; color: string }[] = [
  { category: 'started', title: 'In progress', color: '#eab308' },
  { category: 'unstarted', title: 'Todo', color: '#a1a1aa' },
  { category: 'backlog', title: 'Backlog', color: '#a1a1aa' },
  { category: 'completed', title: 'Done', color: '#22c55e' },
  { category: 'canceled', title: 'Canceled', color: '#71717a' },
];
