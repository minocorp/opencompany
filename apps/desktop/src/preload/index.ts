import { contextBridge, ipcRenderer } from 'electron';
import { channels, type ScreenSource } from '../main/channels.ts';

type Notification = { title: string; body: string; url: string; tag: string };

function subscribe<Value>(channel: string, listener: (value: Value) => void) {
  const handle = (_event: unknown, value: Value) => listener(value);
  ipcRenderer.on(channel, handle);
  return () => void ipcRenderer.removeListener(channel, handle);
}

const { server, version } = ipcRenderer.sendSync(channels.context) as {
  server: string;
  version: string;
};

if (location.protocol === 'file:') {
  // The app's own pages: server setup, connection trouble, screen picker.
  contextBridge.exposeInMainWorld('opencompanyPage', {
    connect: (address: string) =>
      ipcRenderer.invoke(channels.connect, address) as Promise<{ error: string | null }>,
    currentServer: () => ipcRenderer.invoke(channels.currentServer) as Promise<string | null>,
    retry: () => ipcRenderer.send(channels.retry),
    changeServer: () => ipcRenderer.send(channels.changeServer),
    sources: () => ipcRenderer.invoke(channels.sources) as Promise<ScreenSource[]>,
    choose: (choice: { id: string; audio: boolean } | null) =>
      ipcRenderer.send(channels.choose, choice),
  });
} else if (server && location.origin === server) {
  // The server's web app. Keep every addition optional on its side: versions drift.
  contextBridge.exposeInMainWorld('opencompanyDesktop', {
    version,
    platform: process.platform,
    notify: (notification: Notification) => ipcRenderer.send(channels.notify, notification),
    setBadge: (count: number) => ipcRenderer.send(channels.badge, count),
    notificationsEnabled: () => ipcRenderer.invoke(channels.notificationsGet) as Promise<boolean>,
    setNotificationsEnabled: (enabled: boolean) =>
      ipcRenderer.invoke(channels.notificationsSet, enabled) as Promise<void>,
    onNavigate: (listener: (path: string) => void) => subscribe(channels.navigate, listener),
    onAway: (listener: (away: boolean) => void) => {
      void (ipcRenderer.invoke(channels.awayGet) as Promise<boolean>).then(listener);
      return subscribe(channels.away, listener);
    },
  });
}
