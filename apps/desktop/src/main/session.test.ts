import type { Session } from 'electron';
import { expect, it, vi } from 'vite-plus/test';
import { BrowserWindow } from './electron.fake.ts';
import { chooseScreen, configureSession } from './session.ts';
import { store } from './store.ts';

vi.mock('electron', () => import('./electron.fake.ts'));

type Handler = (request: { securityOrigin: string }, callback: (streams: object) => void) => void;

it('a second screen-share request keeps its picker when the first one closes', async () => {
  const origin = 'https://company.example.com';
  store.setServer(origin);
  let share: Handler = () => {};
  const session = {
    setPermissionRequestHandler: () => {},
    setPermissionCheckHandler: () => {},
    setDisplayMediaRequestHandler: (handler: Handler) => {
      share = handler;
    },
    on: () => {},
  };
  configureSession(session as unknown as Session);

  const first = vi.fn();
  const second = vi.fn();
  share({ securityOrigin: origin }, first);
  await vi.waitFor(() => expect(BrowserWindow.opened).toHaveLength(1));
  share({ securityOrigin: origin }, second);
  await vi.waitFor(() => expect(BrowserWindow.opened).toHaveLength(2));
  await vi.waitFor(() => expect(first).toHaveBeenCalledWith({}));
  await new Promise((resolve) => setImmediate(resolve));
  expect(second).not.toHaveBeenCalled();

  chooseScreen({ id: 'screen:1', audio: false });
  await vi.waitFor(() =>
    expect(second).toHaveBeenCalledWith({ video: expect.objectContaining({ id: 'screen:1' }) }),
  );
});
