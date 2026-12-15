import { Notification } from 'electron';
import type { DesktopNotification } from './rules.ts';
import { store } from './store.ts';
import { mainWindow, reveal } from './window.ts';
import { channels } from './channels.ts';

// Kept so they are not collected while showing, and so a newer one with the same tag replaces it.
const shown = new Map<string, Notification>();

export function notify({ title, body, url, tag }: DesktopNotification) {
  const window = mainWindow();
  if (!store.get().notifications || !Notification.isSupported()) return;
  // The person is looking at the app, which shows the message itself.
  if (window?.isVisible() && window.isFocused()) return;

  shown.get(tag)?.close();
  const note = new Notification({ title, body });
  shown.set(tag, note);
  note.on('click', () => {
    reveal();
    mainWindow()?.webContents.send(channels.navigate, url);
  });
  note.on('close', () => {
    if (shown.get(tag) === note) shown.delete(tag);
  });
  note.show();
  if (process.platform !== 'darwin') window?.flashFrame(true);
}

export function setNotificationsEnabled(enabled: boolean) {
  store.set({ notifications: enabled });
  if (!enabled) for (const note of shown.values()) note.close();
}
