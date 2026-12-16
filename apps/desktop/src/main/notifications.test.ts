import { expect, it, vi } from 'vite-plus/test';
import { BrowserWindow, Notification } from './electron.fake.ts';
import { notify } from './notifications.ts';
import { store } from './store.ts';
import { createMainWindow, pageUrl } from './window.ts';

vi.mock('electron', () => import('./electron.fake.ts'));

it('opens the message from a notification even while the window shows another page', () => {
  store.setServer('https://company.example.com');
  const window = createMainWindow({ onGoogleSignIn: () => {} }) as unknown as BrowserWindow;
  window.webContents.url = pageUrl('offline');

  notify({ title: '#general', body: 'hi', url: '/acme/c/1', tag: 'c1' });
  Notification.shown[0]!.emit('click');

  expect(window.webContents.url).toBe('https://company.example.com/acme/c/1');
});
