import { EllipsisIcon, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  ContextMenuItem,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from '@opencompany/ui/components/context-menu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@opencompany/ui/components/dropdown-menu';

type MenuChoices = {
  value: string;
  options: { value: string; label: string }[];
  onChoose: (value: string) => void;
};

export type MenuAction = {
  label: string;
  icon: LucideIcon;
  destructive?: boolean;
} & ({ onSelect: () => void; choices?: never } | { choices: MenuChoices; onSelect?: never });

function split(actions: MenuAction[]) {
  return [
    actions.filter((action) => !action.destructive),
    actions.filter((action) => action.destructive),
  ] as const;
}

export function ContextMenuActions({ actions }: { actions: MenuAction[] }) {
  const [safe, destructive] = split(actions);
  const item = ({ label, icon: Icon, destructive, onSelect, choices }: MenuAction) =>
    choices ? (
      <ContextMenuSub key={label}>
        <ContextMenuSubTrigger>
          <Icon /> {label}
        </ContextMenuSubTrigger>
        <ContextMenuSubContent className="min-w-40">
          <ContextMenuRadioGroup value={choices.value} onValueChange={choices.onChoose}>
            {choices.options.map((option) => (
              <ContextMenuRadioItem key={option.value} value={option.value}>
                {option.label}
              </ContextMenuRadioItem>
            ))}
          </ContextMenuRadioGroup>
        </ContextMenuSubContent>
      </ContextMenuSub>
    ) : (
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
  const item = ({ label, icon: Icon, destructive, onSelect, choices }: MenuAction) =>
    choices ? (
      <DropdownMenuSub key={label}>
        <DropdownMenuSubTrigger>
          <Icon /> {label}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="min-w-40">
          <DropdownMenuRadioGroup value={choices.value} onValueChange={choices.onChoose}>
            {choices.options.map((option) => (
              <DropdownMenuRadioItem key={option.value} value={option.value}>
                {option.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    ) : (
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

export function ActionsMenu({
  label,
  size = 'icon-sm',
  triggerClassName,
  className,
  actions,
  children,
}: {
  label: string;
  size?: 'icon-sm' | 'icon-xs';
  triggerClassName?: string;
  className?: string;
} & ({ actions: MenuAction[]; children?: never } | { children: ReactNode; actions?: never })) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button size={size} variant="ghost" className={triggerClassName} aria-label={label} />
        }
      >
        <EllipsisIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={className}>
        {actions ? <DropdownMenuActions actions={actions} /> : children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export const menuActions = <Action extends MenuAction>(...actions: (Action | false)[]) =>
  actions.filter((action): action is Action => action !== false);
