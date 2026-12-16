import { expect, test } from 'vite-plus/test';
import { shouldReload } from './stale-chunks.ts';

test('reloads for a new version at most once every ten seconds', () => {
  expect(shouldReload(null, 50_000, true)).toBe(true);
  expect(shouldReload(45_000, 50_000, true)).toBe(false);
  expect(shouldReload(39_000, 50_000, true)).toBe(true);
});

test('stays put while offline, where a reload would lose unsaved work', () => {
  expect(shouldReload(null, 50_000, false)).toBe(false);
});
