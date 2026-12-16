import { afterEach, expect, test, vi } from 'vite-plus/test';
import { auth } from './auth.ts';

afterEach(() => vi.unstubAllGlobals());

test('signing out forgets drafts and other data kept on this device', async () => {
  const stored = new Map([
    ['opencompany:draft:viewer:channel', 'half a thought'],
    ['opencompany:frequent-emoji', '{}'],
    ['theme', 'dark'],
  ]);
  vi.stubGlobal('localStorage', {
    ...Object.fromEntries(stored),
    removeItem: (key: string) => stored.delete(key),
  });
  vi.stubGlobal('fetch', async () => new Response('{}'));
  await auth.signOut();
  expect([...stored.keys()]).toEqual(['theme']);
});
