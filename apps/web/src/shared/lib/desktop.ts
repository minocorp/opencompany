type DesktopNotification = { title: string; body: string; url: string; tag: string };

/**
 * What the desktop app adds to the page. Check each function before calling it: the app updates
 * on its own schedule, so it may be older or newer than this web app.
 */
type DesktopBridge = {
  version: string;
  platform: string;
  notify?: (notification: DesktopNotification) => void;
  setBadge?: (count: number) => void;
  notificationsEnabled?: () => Promise<boolean>;
  setNotificationsEnabled?: (enabled: boolean) => Promise<void>;
  onNavigate?: (listener: (path: string) => void) => () => void;
  onAway?: (listener: (away: boolean) => void) => () => void;
};

declare global {
  interface Window {
    opencompanyDesktop?: DesktopBridge;
  }
}

export const desktop: DesktopBridge | undefined = window.opencompanyDesktop;
