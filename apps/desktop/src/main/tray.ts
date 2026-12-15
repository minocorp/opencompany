import { join } from 'node:path';
import { app, Menu, nativeImage, Tray } from 'electron';
import { reveal } from './window.ts';

let tray: Tray | null = null;

/** Windows and Linux keep the app in the tray when its window closes; macOS has the Dock. */
export function createTray() {
  if (process.platform === 'darwin') return;
  const icon = nativeImage.createFromPath(join(__dirname, 'icon.png')).resize({ width: 32 });
  tray = new Tray(icon);
  tray.setToolTip('opencompany');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open opencompany', click: reveal },
      { type: 'separator' },
      { role: 'quit' },
    ]),
  );
  tray.on('click', reveal);
  app.once('before-quit', () => tray?.destroy());
}
