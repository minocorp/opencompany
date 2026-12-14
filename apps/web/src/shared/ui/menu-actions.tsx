import type { LucideIcon } from 'lucide-react';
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
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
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

export const menuActions = <Action extends MenuAction>(...actions: (Action | false)[]) =>
  actions.filter((action): action is Action => action !== false);
