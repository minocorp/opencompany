import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll } from 'vite-plus/test';

/** Just enough of Electron's main process for unit tests: `vi.mock('electron', () => import('./electron.fake.ts'))`. */

let userData: string | undefined;
afterAll(() => {
  if (userData) rmSync(userData, { recursive: true, force: true });
});

export const app = {
  isPackaged: true,
  getPath: () => (userData ??= mkdtempSync(join(tmpdir(), 'opencompany-desktop-test-'))),
  getVersion: () => '1.0.0',
  getLoginItemSettings: () => ({ openAtLogin: false, wasOpenedAtLogin: false }),
};

class WebContents extends EventEmitter {
  url = '';
  sent: unknown[][] = [];
  reloads = 0;
  getURL() {
    return this.url;
  }
  send(...message: unknown[]) {
    this.sent.push(message);
  }
  reload() {
    this.reloads += 1;
  }
}

export class BrowserWindow extends EventEmitter {
  static opened: BrowserWindow[] = [];
  webContents = new WebContents();
  destroyed = false;
  constructor() {
    super();
    BrowserWindow.opened.push(this);
  }
  loadURL(url: string) {
    this.webContents.url = url;
    return Promise.resolve();
  }
  close() {
    if (this.destroyed) return;
    this.destroyed = true;
    setImmediate(() => this.emit('closed'));
  }
  isDestroyed() {
    return this.destroyed;
  }
  isVisible() {
    return false;
  }
  isFocused() {
    return false;
  }
  isMinimized() {
    return false;
  }
  show() {}
  focus() {}
  flashFrame() {}
  setMenuBarVisibility() {}
}

export class Notification extends EventEmitter {
  static shown: Notification[] = [];
  static isSupported() {
    return true;
  }
  show() {
    Notification.shown.push(this);
  }
  close() {
    this.emit('close');
  }
}

export const shown: { message: string; detail?: string }[] = [];

export const dialog = {
  showMessageBox: (options: { message: string; detail?: string }) => {
    shown.push(options);
    return Promise.resolve({ response: 1 });
  },
};

export const desktopCapturer = {
  getSources: () =>
    Promise.resolve([{ id: 'screen:1', name: 'Screen', thumbnail: { toDataURL: () => '' } }]),
};

export const systemPreferences = {
  getMediaAccessStatus: () => 'granted',
  askForMediaAccess: () => Promise.resolve(true),
};

export const nativeTheme = { shouldUseDarkColors: false };
export const screen = { getAllDisplays: () => [] };
export const shell = { openExternal: () => Promise.resolve() };
