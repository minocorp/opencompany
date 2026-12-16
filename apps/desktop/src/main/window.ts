import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BrowserWindow, nativeTheme, screen, shell, type WebContents } from 'electron';
import { channels } from './channels.ts';
import { openedAtLogin } from './login.ts';
import { googleSignIn, isExternal, isInside } from './rules.ts';
import { store } from './store.ts';

const pages = ['setup', 'offline', 'picker'] as const;

export type Page = (typeof pages)[number];

const pagesDir = join(__dirname, 'pages');
/** A renderer that crashes again within this time is not reloaded, so a page that crashes on load can't loop. */
const crashBackoff = 30_000;
export const preloadPath = join(__dirname, 'preload.cjs');

export function pageUrl(name: Page, query: Record<string, string> = {}) {
  const url = pathToFileURL(join(pagesDir, `${name}.html`));
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  return url.href;
}

/** Whether a URL is one of the app's own pages. */
export function isPage(url: string, name?: Page) {
  const bare = url.split(/[?#]/)[0];
  const names: readonly Page[] = name ? [name] : pages;
  return names.some((page) => bare === pathToFileURL(join(pagesDir, `${page}.html`)).href);
}

const isGoogleAccounts = (url: string) => {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === 'https:' && hostname === 'accounts.google.com';
  } catch {
    return false;
  }
};

export const isOnServer = (url: string) => isInside(url, store.server());

let main: BrowserWindow | null = null;
let quitting = false;
let onGoogleSignIn: (redirect: string) => void = () => {};

export const mainWindow = () => main;

export function setQuitting() {
  quitting = true;
}

export function reveal() {
  if (!main) return;
  if (main.isMinimized()) main.restore();
  main.show();
  main.focus();
}

export function showServer(path = '/') {
  const origin = store.server();
  if (!main) return;
  if (!origin) return void main.loadURL(pageUrl('setup'));
  const target = new URL(path, origin).href;
  void main.loadURL(isInside(target, origin) ? target : origin);
}

/** Opens a path of the server: the page navigates itself when it shows the server. */
export function openPath(path: string) {
  reveal();
  const contents = main?.webContents;
  if (contents && isOnServer(contents.getURL())) contents.send(channels.navigate, path);
  else showServer(path);
}

export function showSetup() {
  void main?.loadURL(pageUrl('setup'));
}

/** Keeps every page of the app on its server: other links open in the system browser. */
export function guard(contents: WebContents) {
  contents.on('will-attach-webview', (event) => event.preventDefault());

  contents.on('will-navigate', (event, url) => {
    const origin = store.server();
    const signIn = googleSignIn(url, origin);
    if (signIn !== null) {
      event.preventDefault();
      return onGoogleSignIn(signIn);
    }
    // Connecting Google to a signed-in account happens on Google's own pages.
    if (isInside(url, origin) || isGoogleAccounts(url)) return;
    event.preventDefault();
    if (isExternal(url)) void shell.openExternal(url);
  });

  contents.setWindowOpenHandler(({ url }) => {
    const origin = store.server();
    const signIn = googleSignIn(url, origin);
    if (signIn !== null) {
      onGoogleSignIn(signIn);
      return { action: 'deny' };
    }
    // Files and previews need the session, so they open in an app window.
    if (isInside(url, origin))
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          autoHideMenuBar: true,
          webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
        },
      };
    if (isExternal(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
}

function visibleBounds() {
  const saved = store.get().window;
  if (!saved) return null;
  const visible = screen.getAllDisplays().some(({ workArea }) => {
    const right = Math.min(saved.x + saved.width, workArea.x + workArea.width);
    const bottom = Math.min(saved.y + saved.height, workArea.y + workArea.height);
    return (
      right - Math.max(saved.x, workArea.x) > 100 && bottom - Math.max(saved.y, workArea.y) > 100
    );
  });
  return visible ? saved : null;
}

export function createMainWindow(options: { onGoogleSignIn: (redirect: string) => void }) {
  onGoogleSignIn = options.onGoogleSignIn;
  const bounds = visibleBounds();
  const window = new BrowserWindow({
    width: bounds?.width ?? 1280,
    height: bounds?.height ?? 820,
    ...(bounds && { x: bounds.x, y: bounds.y }),
    minWidth: 720,
    minHeight: 480,
    show: false,
    title: 'opencompany',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0a0a0a' : '#ffffff',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: true,
      // Notifications arrive through the page, so it keeps running while hidden.
      backgroundThrottling: false,
    },
  });
  main = window;
  if (bounds?.maximized) window.maximize();
  window.once('ready-to-show', () => {
    if (!openedAtLogin()) window.show();
  });

  let saveTimer: NodeJS.Timeout | undefined;
  const saveBounds = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (window.isDestroyed() || window.isMinimized() || window.isFullScreen()) return;
      store.set({ window: { ...window.getNormalBounds(), maximized: window.isMaximized() } });
    }, 500);
  };
  window.on('resize', saveBounds);
  window.on('move', saveBounds);

  window.on('close', (event) => {
    if (quitting) return;
    if (process.platform === 'darwin' || store.get().closeToTray) {
      event.preventDefault();
      if (window.isFullScreen()) {
        window.once('leave-full-screen', () => window.hide());
        window.setFullScreen(false);
      } else window.hide();
    }
  });
  window.on('closed', () => {
    main = null;
  });

  const showOffline = () =>
    void window.loadURL(pageUrl('offline', { server: store.server() ?? '' }));
  window.webContents.on('did-fail-load', (_event, code, _description, url, isMainFrame) => {
    // -3 is a navigation the app itself cancelled.
    if (!isMainFrame || code === -3 || isPage(url)) return;
    showOffline();
  });
  let lastCrash = -Infinity;
  window.webContents.on('render-process-gone', (_event, { reason }) => {
    if (reason === 'clean-exit' || reason === 'launch-failed' || reason === 'integrity-failure')
      return;
    const crashedRecently = Date.now() - lastCrash < crashBackoff;
    lastCrash = Date.now();
    if (!crashedRecently) window.webContents.reload();
    else if (!isPage(window.webContents.getURL())) showOffline();
  });

  showServer();
  return window;
}
