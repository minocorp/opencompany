import { BellIcon } from 'lucide-react';
import { DropdownMenuCheckboxItem } from '@opencompany/ui/components/dropdown-menu';
import { usePushNotifications } from '../model/use-push.ts';

const hints = {
  unsupported: 'Not supported in this browser',
  blocked: 'Blocked in browser settings',
};

export function NotificationsItem() {
  const { state, pending, setEnabled } = usePushNotifications();
  const unavailable = state === 'unsupported' || state === 'blocked';
  return (
    <DropdownMenuCheckboxItem
      checked={state === 'on'}
      disabled={!state || unavailable || pending}
      closeOnClick={false}
      onCheckedChange={setEnabled}
    >
      <BellIcon />
      <span className="grid leading-tight">
        Notifications
        {unavailable && <span className="text-xs text-muted-foreground">{hints[state]}</span>}
      </span>
    </DropdownMenuCheckboxItem>
  );
}
