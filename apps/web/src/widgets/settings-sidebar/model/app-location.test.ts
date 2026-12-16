import { expect, test } from 'vite-plus/test';
import { inWorkspace } from './app-location.ts';

test('a place belongs to a workspace only under its own slug', () => {
  expect(inWorkspace('/acme', 'acme')).toBe(true);
  expect(inWorkspace('/acme/c/1?thread=2', 'acme')).toBe(true);
  expect(inWorkspace('/acme?tab=home', 'acme')).toBe(true);
  expect(inWorkspace('/acme-labs/c/1', 'acme')).toBe(false);
  expect(inWorkspace('/acmes', 'acme')).toBe(false);
});
