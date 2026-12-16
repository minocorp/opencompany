import { expect, test } from 'vite-plus/test';
import { titleToSave } from './title.ts';

test('surrounding spaces alone are not a change', () => {
  expect(titleToSave('Roadmap ', 'Roadmap')).toBeNull();
  expect(titleToSave('  Roadmap', 'Roadmap')).toBeNull();
});

test('a changed title is saved trimmed', () => {
  expect(titleToSave(' Roadmap 2027 ', 'Roadmap')).toBe('Roadmap 2027');
});

test('clearing the title saves an empty one', () => {
  expect(titleToSave('   ', 'Roadmap')).toBe('');
});
