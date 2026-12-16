import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { channels } from './channels.ts';
import { BrowserWindow } from './electron.fake.ts';
import { store } from './store.ts';
import { createMainWindow, openPath, pageUrl, showServer } from './window.ts';

vi.mock('electron', () => import('./electron.fake.ts'));

const origin = 'https://company.example.com';

describe('main window', () => {
  let window: BrowserWindow;
  beforeEach(() => {
    store.setServer(origin);
    window = createMainWindow({ onGoogleSignIn: () => {} }) as unknown as BrowserWindow;
  });

  it('opens a path in the page on the server, and loads it from any other page', () => {
    openPath('/acme/c/1');
    expect(window.webContents.sent).toEqual([[channels.navigate, '/acme/c/1']]);

    window.webContents.url = pageUrl('offline');
    openPath('/acme/c/2');
    expect(window.webContents.url).toBe(`${origin}/acme/c/2`);
  });

  it('never loads another site for a path', () => {
    showServer('//evil.test/');
    expect(window.webContents.url).toBe(origin);
  });

  describe('when the renderer goes away', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      window.webContents.url = `${origin}/acme`;
    });
    afterEach(() => {
      vi.useRealTimers();
    });
    const gone = (reason: string) => window.webContents.emit('render-process-gone', {}, { reason });

    it('reloads after a crash, and again once the last crash is long past', () => {
      gone('crashed');
      gone('clean-exit');
      vi.advanceTimersByTime(31_000);
      gone('oom');
      expect(window.webContents.reloads).toBe(2);
      expect(window.webContents.url).toBe(`${origin}/acme`);
    });

    it('shows the offline page instead of reloading a page that keeps crashing', () => {
      gone('crashed');
      vi.advanceTimersByTime(5_000);
      gone('crashed');
      expect(window.webContents.reloads).toBe(1);
      expect(window.webContents.url).toBe(pageUrl('offline', { server: origin }));
      gone('crashed');
      expect(window.webContents.url).toBe(pageUrl('offline', { server: origin }));
    });

    it('leaves a renderer that could not start alone', () => {
      gone('launch-failed');
      gone('integrity-failure');
      expect(window.webContents.reloads).toBe(0);
      expect(window.webContents.url).toBe(`${origin}/acme`);
    });
  });
});
