import { app } from 'electron';

/** Opening at login is offered where the system supports it: macOS and Windows. */
export const loginItemsSupported = process.platform === 'darwin' || process.platform === 'win32';

// Windows tells the app it started at login through this argument.
const hidden = ['--hidden'];

export function opensAtLogin() {
  return app.getLoginItemSettings(process.platform === 'win32' ? { args: hidden } : undefined)
    .openAtLogin;
}

export function setOpensAtLogin(open: boolean) {
  app.setLoginItemSettings(
    process.platform === 'win32' ? { openAtLogin: open, args: hidden } : { openAtLogin: open },
  );
}

/** Started by the system at login, so the window stays out of the way. */
export function openedAtLogin() {
  return process.platform === 'darwin'
    ? app.getLoginItemSettings().wasOpenedAtLogin
    : process.argv.includes(hidden[0]!);
}
