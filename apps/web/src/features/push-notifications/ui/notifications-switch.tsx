import { Switch } from '@opencompany/ui/components/switch';
import { usePushNotifications } from '../model/use-push.ts';

const hints = {
  unsupported: 'This browser can’t show notifications.',
  blocked: 'Notifications are blocked in your browser settings.',
};

export function useNotificationsHint() {
  const { state } = usePushNotifications();
  return state === 'unsupported' || state === 'blocked' ? hints[state] : null;
}

export function NotificationsSwitch({ id }: { id: string }) {
  const { state, pending, setEnabled } = usePushNotifications();
  const unavailable = state === 'unsupported' || state === 'blocked';
  return (
    <Switch
      id={id}
      checked={state === 'on'}
      disabled={!state || unavailable || pending}
      onCheckedChange={setEnabled}
    />
  );
}
