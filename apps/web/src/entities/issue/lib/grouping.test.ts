import { expect, test } from 'vite-plus/test';
import { issuesByCategory } from './grouping.ts';

const teams = [
  {
    statuses: [
      { id: 'eng-todo', category: 'unstarted' as const },
      { id: 'eng-doing', category: 'started' as const },
      { id: 'eng-done', category: 'completed' as const },
    ],
  },
  {
    statuses: [
      { id: 'ops-later', category: 'backlog' as const },
      { id: 'ops-doing', category: 'started' as const },
      { id: 'ops-dropped', category: 'canceled' as const },
    ],
  },
];

test('issues from every team land in the group of their own status category', () => {
  const issues = [
    { id: 'ENG-1', statusId: 'eng-doing' },
    { id: 'OPS-1', statusId: 'ops-doing' },
    { id: 'ENG-2', statusId: 'eng-done' },
    { id: 'OPS-2', statusId: 'ops-later' },
    { id: 'OPS-3', statusId: 'ops-dropped' },
    { id: 'ENG-3', statusId: 'eng-todo' },
  ];
  const groups = issuesByCategory(teams, issues);
  expect(groups.map(({ key, issues: grouped }) => [key, grouped.map(({ id }) => id)])).toEqual([
    ['started', ['ENG-1', 'OPS-1']],
    ['unstarted', ['ENG-3']],
    ['backlog', ['OPS-2']],
    ['completed', ['ENG-2']],
    ['canceled', ['OPS-3']],
  ]);
});

test('finished groups start collapsed', () => {
  const collapsed = issuesByCategory(teams, [])
    .filter((group) => group.collapsed)
    .map(({ key }) => key);
  expect(collapsed).toEqual(['completed', 'canceled']);
});

test('an issue whose status is not known yet is left out', () => {
  const groups = issuesByCategory([], [{ id: 'ENG-1', statusId: 'eng-doing' }]);
  expect(groups.every(({ issues }) => issues.length === 0)).toBe(true);
});
