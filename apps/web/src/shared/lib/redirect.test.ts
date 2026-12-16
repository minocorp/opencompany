import { expect, test } from 'vite-plus/test';
import { safeRedirect } from './redirect.ts';

test('keeps a path on this site', () => {
  expect(safeRedirect('/acme/inbox?tab=all#top')).toBe('/acme/inbox?tab=all#top');
});

test('sends every other target home', () => {
  for (const target of [
    undefined,
    '',
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '/\\/evil.example',
    '/\t/evil.example',
    '/\n/evil.example',
    '/.//evil.example',
    '/x/..//evil.example',
    '// x',
    '//exa mple',
    '/\\ x',
    '//[',
    '//:99999',
  ])
    expect(safeRedirect(target)).toBe('/');
});
