self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  const notification = event.data?.json();
  if (!notification) return;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (windows.some((client) => client.focused && client.visibilityState === 'visible')) return;
      await self.registration.showNotification(notification.title, {
        body: notification.body,
        tag: notification.tag,
        renotify: true,
        data: { url: notification.url },
      });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? '/', self.location.origin).href;
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: 'window' });
      if (!open) return self.clients.openWindow(url);
      await open.focus();
      // The open app moves itself instead of reloading, so a call it's in keeps going.
      const { pathname, search, hash } = new URL(url);
      open.postMessage({ type: 'navigate', path: pathname + search + hash });
    })(),
  );
});
