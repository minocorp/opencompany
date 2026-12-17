import { client } from '@/shared/api';
import { desktop } from '@/shared/lib';

export type PushState = 'unsupported' | 'blocked' | 'off' | 'on';

const supported = () =>
  !desktop && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** A notification click asks the open app to `navigate` rather than reloading it. */
export function registerServiceWorker(navigate: (path: string) => void) {
  if (!supported()) return;
  navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  navigator.serviceWorker.addEventListener(
    'message',
    ({ data }: MessageEvent<{ type?: string; path?: string } | null>) => {
      if (data?.type === 'navigate' && data.path) navigate(data.path);
    },
  );
}

async function currentSubscription() {
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

async function save(subscription: PushSubscription) {
  const { endpoint, keys } = subscription.toJSON();
  if (!endpoint || !keys?.p256dh || !keys.auth)
    throw new Error('This browser returned an unusable subscription');
  await client.notifications.subscribe({
    endpoint,
    keys: { p256dh: keys.p256dh, auth: keys.auth },
  });
}

export async function pushState(): Promise<PushState> {
  if (desktop?.notificationsEnabled) return (await desktop.notificationsEnabled()) ? 'on' : 'off';
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const subscription = await currentSubscription();
  if (!subscription || Notification.permission !== 'granted') return 'off';
  await save(subscription);
  return 'on';
}

async function enablePush() {
  if ((await Notification.requestPermission()) !== 'granted')
    throw new Error('Allow notifications for this site in your browser settings');
  const registration = await navigator.serviceWorker.ready;
  const { publicKey } = await client.notifications.pushKey();
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: publicKey,
    }));
  await save(subscription);
}

export async function disablePush() {
  if (!supported()) return;
  const subscription = await currentSubscription();
  if (!subscription) return;
  await client.notifications
    .unsubscribe({ endpoint: subscription.endpoint })
    .catch(() => undefined);
  await subscription.unsubscribe();
}

/** Turns notifications on or off on this device: the desktop app's own, or this browser's push. */
export async function setNotifications(on: boolean) {
  if (desktop?.setNotificationsEnabled) return desktop.setNotificationsEnabled(on);
  return on ? enablePush() : disablePush();
}
