import { EllipsisIcon, type LucideIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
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
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';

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

/** The parts of a dropdown or a context menu that a list of actions needs. */
const kits = {
  dropdown: {
    Item: DropdownMenuItem,
    Separator: DropdownMenuSeparator,
    Sub: DropdownMenuSub,
    SubTrigger: DropdownMenuSubTrigger,
    SubContent: DropdownMenuSubContent,
    RadioGroup: DropdownMenuRadioGroup,
    RadioItem: DropdownMenuRadioItem,
  },
  context: {
    Item: ContextMenuItem,
    Separator: ContextMenuSeparator,
    Sub: ContextMenuSub,
    SubTrigger: ContextMenuSubTrigger,
    SubContent: ContextMenuSubContent,
    RadioGroup: ContextMenuRadioGroup,
    RadioItem: ContextMenuRadioItem,
  },
};

/** Actions in order, with destructive ones last behind a gap. */
function MenuActions({ actions, kit }: { actions: MenuAction[]; kit: keyof typeof kits }) {
  const { Item, Separator, Sub, SubTrigger, SubContent, RadioGroup, RadioItem } = kits[kit];
  const safe = actions.filter((action) => !action.destructive);
  const destructive = actions.filter((action) => action.destructive);
  const item = ({ label, icon: Icon, destructive, onSelect, choices }: MenuAction) =>
    choices ? (
      <Sub key={label}>
        <SubTrigger>
          <Icon /> {label}
        </SubTrigger>
        <SubContent>
          <RadioGroup value={choices.value} onValueChange={choices.onChoose}>
            {choices.options.map((option) => (
              <RadioItem key={option.value} value={option.value}>
                {option.label}
              </RadioItem>
            ))}
          </RadioGroup>
        </SubContent>
      </Sub>
    ) : (
      <Item key={label} variant={destructive ? 'destructive' : 'default'} onClick={onSelect}>
        <Icon /> {label}
      </Item>
    );
  return (
    <>
      {safe.map(item)}
      {safe.length > 0 && destructive.length > 0 && <Separator />}
      {destructive.map(item)}
    </>
  );
}

export function ContextMenuActions({ actions }: { actions: MenuAction[] }) {
  return <MenuActions actions={actions} kit="context" />;
}

function DropdownMenuActions({ actions }: { actions: MenuAction[] }) {
  return <MenuActions actions={actions} kit="dropdown" />;
}

export function ActionsMenu({
  label,
  size = 'icon-sm',
  variant = 'ghost',
  icon: Icon = EllipsisIcon,
  trigger,
  tooltip = false,
  triggerClassName,
  className,
  actions,
  children,
}: {
  label: string;
  size?: 'icon-sm' | 'icon-xs';
  variant?: 'ghost' | 'secondary';
  icon?: LucideIcon;
  trigger?: ReactElement;
  tooltip?: boolean;
  triggerClassName?: string;
  className?: string;
} & ({ actions: MenuAction[]; children?: never } | { children: ReactNode; actions?: never })) {
  const button = trigger ?? (
    <Button size={size} variant={variant} className={triggerClassName} aria-label={label} />
  );
  return (
    <DropdownMenu>
      {tooltip ? (
        <Tooltip>
          <TooltipTrigger render={<DropdownMenuTrigger render={button} />}>
            <Icon />
          </TooltipTrigger>
          <TooltipContent>{label}</TooltipContent>
        </Tooltip>
      ) : (
        <DropdownMenuTrigger render={button}>
          <Icon />
        </DropdownMenuTrigger>
      )}
      <DropdownMenuContent align="end" className={className}>
        {actions ? <DropdownMenuActions actions={actions} /> : children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export const menuActions = <Action extends MenuAction>(...actions: (Action | false)[]) =>
  actions.filter((action): action is Action => action !== false);
