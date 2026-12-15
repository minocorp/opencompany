import { app, session } from 'electron';
import { finishGoogleSignIn, startGoogleSignIn } from './auth.ts';
import { watchAway } from './away.ts';
import { channels } from './channels.ts';
import { attachContextMenu } from './context-menu.ts';
import { registerIpc } from './ipc.ts';
import { buildMenu } from './menu.ts';
import { deepLinkIn, isInside, parseDeepLink } from './rules.ts';
import { configureSession } from './session.ts';
import { store } from './store.ts';
import { createTray } from './tray.ts';
import { startUpdates } from './updater.ts';
import { createMainWindow, guard, mainWindow, reveal, setQuitting, showServer } from './window.ts';

const scheme = 'opencompany';

// A separate profile, for running a second copy in development or under test.
if (process.env.OPENCOMPANY_PROFILE) app.setPath('userData', process.env.OPENCOMPANY_PROFILE);

if (!app.requestSingleInstanceLock()) app.quit();
else start();

function openDeepLink(value: string | null) {
  const link = value ? parseDeepLink(value) : null;
  if (!link) return reveal();
  if (link.kind === 'auth') return void finishGoogleSignIn(link);
  reveal();
  const contents = mainWindow()?.webContents;
  if (contents && isInside(contents.getURL(), store.server()))
    contents.send(channels.navigate, link.path);
  else showServer(link.path);
}

function start() {
  app.setAppUserModelId('io.minocorp.opencompany');
  // In development the app runs through the Electron binary, which needs its entry passed along.
  if (process.defaultApp && process.argv[1])
    app.setAsDefaultProtocolClient(scheme, process.execPath, [process.argv[1]]);
  else app.setAsDefaultProtocolClient(scheme);

  let pendingLink = deepLinkIn(process.argv);
  // macOS delivers links by event, even the one that launched the app.
  app.on('open-url', (event, url) => {
    event.preventDefault();
    if (app.isReady() && mainWindow()) openDeepLink(url);
    else pendingLink = url;
  });
  app.on('second-instance', (_event, argv) => openDeepLink(deepLinkIn(argv)));

  app.on('web-contents-created', (_event, contents) => {
    guard(contents);
    attachContextMenu(contents);
  });

  void app.whenReady().then(() => {
    configureSession(session.defaultSession);
    registerIpc();
    buildMenu();
    createMainWindow({ onGoogleSignIn: startGoogleSignIn });
    createTray();
    watchAway();
    startUpdates();
    if (pendingLink) openDeepLink(pendingLink);
    pendingLink = null;
  });

  app.on('activate', () => {
    if (mainWindow()) reveal();
    else createMainWindow({ onGoogleSignIn: startGoogleSignIn });
  });
  app.on('before-quit', setQuitting);
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
