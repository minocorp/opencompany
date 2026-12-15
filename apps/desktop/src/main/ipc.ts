import { app, ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { isAway, onAway } from './away.ts';
import { setBadge } from './badge.ts';
import { channels } from './channels.ts';
import { notify, setNotificationsEnabled } from './notifications.ts';
import { isOpencompany, isInside, notification, serverOrigin } from './rules.ts';
import { chooseScreen, screenSources } from './session.ts';
import { store } from './store.ts';
import { isPage, mainWindow, showServer, showSetup, type Page } from './window.ts';

type Event = IpcMainEvent | IpcMainInvokeEvent;

const urlOf = (event: Event) => event.senderFrame?.url ?? '';
const fromServer = (event: Event) => isInside(urlOf(event), store.server());
const fromPage = (event: Event, page: Page) => isPage(urlOf(event), page);

async function connect(input: unknown) {
  const origin = typeof input === 'string' ? serverOrigin(input) : null;
  if (!origin) return { error: 'Enter the address of your opencompany server.' };
  try {
    const response = await fetch(new URL('/auth/options', origin), {
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok || !isOpencompany(await response.json().catch(() => null)))
      return { error: `${origin} doesn’t look like an opencompany server.` };
  } catch {
    return { error: `Couldn’t reach ${origin}. Check the address and your connection.` };
  }
  store.setServer(origin);
  showServer();
  return { error: null };
}

export function registerIpc() {
  // Pages learn the server so the preload exposes the bridge to it alone.
  ipcMain.on(channels.context, (event) => {
    event.returnValue = { server: store.server() ?? '', version: app.getVersion() };
  });

  ipcMain.on(channels.notify, (event, value: unknown) => {
    const checked = fromServer(event) ? notification(value) : null;
    if (checked) notify(checked);
  });
  ipcMain.on(channels.badge, (event, count: unknown) => {
    if (fromServer(event) && typeof count === 'number' && Number.isFinite(count)) setBadge(count);
  });
  ipcMain.handle(channels.notificationsGet, (event) =>
    fromServer(event) ? store.get().notifications : false,
  );
  ipcMain.handle(channels.notificationsSet, (event, enabled: unknown) => {
    if (fromServer(event) && typeof enabled === 'boolean') setNotificationsEnabled(enabled);
  });
  ipcMain.handle(channels.awayGet, (event) => (fromServer(event) ? isAway() : false));
  onAway((away) => {
    const contents = mainWindow()?.webContents;
    if (contents && isInside(contents.getURL(), store.server())) contents.send(channels.away, away);
  });

  ipcMain.handle(channels.connect, (event, input: unknown) =>
    fromPage(event, 'setup') ? connect(input) : { error: 'Not allowed' },
  );
  ipcMain.handle(channels.currentServer, (event) =>
    fromPage(event, 'setup') || fromPage(event, 'offline') ? store.server() : null,
  );
  ipcMain.on(channels.retry, (event) => {
    if (fromPage(event, 'offline')) showServer();
  });
  ipcMain.on(channels.changeServer, (event) => {
    if (fromPage(event, 'offline')) showSetup();
  });

  ipcMain.handle(channels.sources, (event) => (fromPage(event, 'picker') ? screenSources() : []));
  ipcMain.on(channels.choose, (event, choice: unknown) => {
    if (!fromPage(event, 'picker')) return;
    const valid =
      typeof choice === 'object' &&
      choice !== null &&
      typeof (choice as { id?: unknown }).id === 'string' &&
      typeof (choice as { audio?: unknown }).audio === 'boolean';
    chooseScreen(valid ? (choice as { id: string; audio: boolean }) : null);
  });
}
