import { app, dialog } from 'electron';
import electronUpdater, { type UpdateCheckResult } from 'electron-updater';

const { autoUpdater } = electronUpdater;
const every = 6 * 60 * 60 * 1000;

/** Updates from GitHub Releases. Packaged builds only; deb installs update through apt. */
export function startUpdates() {
  if (!app.isPackaged) return;
  autoUpdater.logger = null;
  const check = () => void autoUpdater.checkForUpdatesAndNotify().catch(() => undefined);
  check();
  setInterval(check, every).unref();
}

export async function checkForUpdates() {
  if (!app.isPackaged) {
    await dialog.showMessageBox({ message: 'Updates work in installed builds only.' });
    return;
  }
  let result: UpdateCheckResult | null;
  try {
    result = await autoUpdater.checkForUpdates();
  } catch {
    await dialog.showMessageBox({
      type: 'warning',
      message: 'Couldn’t check for updates',
      detail: 'Check your connection, then try again.',
    });
    return;
  }
  if (!result) await dialog.showMessageBox({ message: 'Updates work in installed builds only.' });
  else if (result.isUpdateAvailable)
    await dialog.showMessageBox({
      message: `Downloading opencompany ${result.updateInfo.version}`,
      detail: 'It installs when you quit opencompany.',
    });
  else
    await dialog.showMessageBox({
      message: 'opencompany is up to date',
      detail: `Version ${app.getVersion()}`,
    });
}
