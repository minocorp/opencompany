import { afterEach, expect, test, vi } from 'vite-plus/test';
import { disablePush } from './push.ts';

vi.mock('@/shared/api', () => ({ client: {} }));
vi.mock('@/shared/lib', () => ({ desktop: undefined }));

afterEach(() => vi.unstubAllGlobals());

test('turning push off finishes when no service worker was ever registered', async () => {
  vi.stubGlobal('window', { PushManager: class {}, Notification: class {} });
  vi.stubGlobal('navigator', {
    serviceWorker: {
      ready: new Promise(() => {}),
      getRegistration: async () => undefined,
    },
  });
  await expect(disablePush()).resolves.toBeUndefined();
});
