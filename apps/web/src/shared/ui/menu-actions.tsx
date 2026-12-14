import type { LucideIcon } from 'lucide-react';
import { ContextMenuItem, ContextMenuSeparator } from '@opencompany/ui/components/context-menu';
import { DropdownMenuItem, DropdownMenuSeparator } from '@opencompany/ui/components/dropdown-menu';

export type MenuAction = {
  label: string;
  icon: LucideIcon;
  destructive?: boolean;
  onSelect: () => void;
};

function split(actions: MenuAction[]) {
  return [
    actions.filter((action) => !action.destructive),
    actions.filter((action) => action.destructive),
  ] as const;
}

export function ContextMenuActions({ actions }: { actions: MenuAction[] }) {
  const [safe, destructive] = split(actions);
  const item = ({ label, icon: Icon, destructive, onSelect }: MenuAction) => (
    <ContextMenuItem
      key={label}
      variant={destructive ? 'destructive' : 'default'}
      onClick={onSelect}
    >
      <Icon /> {label}
    </ContextMenuItem>
  );
  return (
    <>
      {safe.map(item)}
      {safe.length > 0 && destructive.length > 0 && <ContextMenuSeparator />}
      {destructive.map(item)}
    </>
  );
}

export function DropdownMenuActions({ actions }: { actions: MenuAction[] }) {
  const [safe, destructive] = split(actions);
  const item = ({ label, icon: Icon, destructive, onSelect }: MenuAction) => (
    <DropdownMenuItem
      key={label}
      variant={destructive ? 'destructive' : 'default'}
      onClick={onSelect}
    >
      <Icon /> {label}
    </DropdownMenuItem>
  );
  return (
    <>
      {safe.map(item)}
      {safe.length > 0 && destructive.length > 0 && <DropdownMenuSeparator />}
      {destructive.map(item)}
    </>
  );
}

export const menuActions = <Action extends MenuAction>(...actions: (Action | false)[]) =>
  actions.filter((action): action is Action => action !== false);
