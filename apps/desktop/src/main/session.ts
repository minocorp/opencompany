import {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  shell,
  systemPreferences,
  type Session,
  type Streams,
} from 'electron';
import { isInside } from './rules.ts';
import { store } from './store.ts';
import { mainWindow, pageUrl, preloadPath } from './window.ts';
import type { ScreenSource } from './channels.ts';

const allowed = new Set([
  'media',
  'display-capture',
  'clipboard-sanitized-write',
  'fullscreen',
  'speaker-selection',
]);

const fromServer = (url: string) => isInside(url, store.server());

async function askForDevices(mediaTypes: string[] = []) {
  if (process.platform !== 'darwin') return true;
  const wanted = mediaTypes.length ? mediaTypes : ['audio'];
  for (const type of wanted) {
    const device = type === 'video' ? 'camera' : 'microphone';
    if (!(await systemPreferences.askForMediaAccess(device))) return false;
  }
  return true;
}

let picking: {
  sources: Electron.DesktopCapturerSource[];
  done: (choice: { id: string; audio: boolean } | null) => void;
} | null = null;

export function screenSources(): ScreenSource[] {
  return (picking?.sources ?? []).map((source) => ({
    id: source.id,
    name: source.name,
    thumbnail: source.thumbnail.toDataURL(),
    screen: source.id.startsWith('screen:'),
  }));
}

export function chooseScreen(choice: { id: string; audio: boolean } | null) {
  picking?.done(choice);
}

async function screenAccessGranted() {
  if (process.platform !== 'darwin') return true;
  if (systemPreferences.getMediaAccessStatus('screen') !== 'denied') return true;
  const { response } = await dialog.showMessageBox({
    type: 'info',
    message: 'Allow opencompany to record your screen',
    detail:
      'To share your screen, turn on opencompany in System Settings → Privacy & Security → Screen & System Audio Recording, then quit and reopen opencompany.',
    buttons: ['Open System Settings', 'Cancel'],
    defaultId: 0,
    cancelId: 1,
  });
  if (response === 0)
    void shell.openExternal(
      'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
    );
  return false;
}

/** Shows the app's own picker of screens and windows, and resolves with what was chosen. */
async function pick(): Promise<Streams> {
  if (!(await screenAccessGranted())) return {};
  const sources = await desktopCapturer.getSources({
    types: ['screen', 'window'],
    thumbnailSize: { width: 320, height: 200 },
    fetchWindowIcons: false,
  });
  if (sources.length === 0) return {};

  picking?.done(null);
  const parent = mainWindow() ?? undefined;
  const picker = new BrowserWindow({
    ...(parent && { parent, modal: process.platform !== 'linux' }),
    width: 760,
    height: 560,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    show: false,
    title: 'Share your screen',
    webPreferences: { preload: preloadPath, contextIsolation: true, sandbox: true },
  });
  picker.setMenuBarVisibility(false);

  const choice = await new Promise<{ id: string; audio: boolean } | null>((resolve) => {
    picking = {
      sources,
      done: (value) => {
        picking = null;
        resolve(value);
        if (!picker.isDestroyed()) picker.close();
      },
    };
    picker.on('closed', () => picking?.done(null));
    picker.once('ready-to-show', () => picker.show());
    void picker.loadURL(
      pageUrl('picker', { audio: process.platform === 'win32' ? 'available' : 'unavailable' }),
    );
  });

  const source = choice && sources.find(({ id }) => id === choice.id);
  if (!source) return {};
  return choice.audio && process.platform === 'win32'
    ? { video: source, audio: 'loopback' }
    : { video: source };
}

function handleDownloads(session: Session) {
  session.on('will-download', (_event, item) => {
    const window = mainWindow();
    item.on('updated', () => {
      const total = item.getTotalBytes();
      if (total > 0) window?.setProgressBar(item.getReceivedBytes() / total);
    });
    item.once('done', (_done, state) => {
      window?.setProgressBar(-1);
      if (state === 'completed' && process.platform === 'darwin')
        app.dock?.downloadFinished(item.getSavePath());
    });
  });
}

export function configureSession(session: Session) {
  session.setPermissionRequestHandler((contents, permission, callback, details) => {
    if (!allowed.has(permission) || !fromServer(details.requestingUrl)) return callback(false);
    if (permission !== 'media') return callback(true);
    void askForDevices('mediaTypes' in details ? details.mediaTypes : []).then(callback);
  });
  session.setPermissionCheckHandler((_contents, permission, requestingOrigin) =>
    allowed.has(permission) ? fromServer(requestingOrigin) : false,
  );
  session.setDisplayMediaRequestHandler(
    (request, callback) => {
      if (!fromServer(request.securityOrigin)) return callback({});
      void pick()
        .catch(() => ({}))
        .then(callback);
    },
    // On macOS 15 and later, the system's own picker is used instead of the app's.
    { useSystemPicker: true },
  );
  handleDownloads(session);
}
