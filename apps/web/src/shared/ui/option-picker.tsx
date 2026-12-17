import { useState, isValidElement, type ReactElement, type ReactNode } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@opencompany/ui/components/command';
import { Popover, PopoverContent, PopoverTrigger } from '@opencompany/ui/components/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { cn } from '@opencompany/ui/lib/utils';
import { propertyButton } from './layout.tsx';

type PickerOption<Value> = {
  value: Value;
  label: string;
  icon?: ReactNode;
  /** Words besides the label that find this option. */
  keywords?: string[];
};

/**
 * The usual trigger: an icon and the current value. `field` is a full-width property row,
 * `icon` is a bare icon button for dense rows, named by a tooltip. `muted` dims a value that
 * is not set yet.
 */
type PickerLook = {
  label: string;
  icon?: ReactNode;
  muted?: boolean;
  variant?: 'field' | 'icon';
};

function lookOf({ label, icon, muted, variant = 'field' }: PickerLook) {
  if (variant === 'icon')
    return (
      <Button variant="ghost" size="icon-sm" className="-m-1.5" aria-label={label}>
        {icon}
      </Button>
    );
  return (
    <Button variant="ghost" className={propertyButton}>
      {icon}
      <span className={cn('truncate', muted && 'text-muted-foreground')}>{label}</span>
    </Button>
  );
}

/** Matches on the label and keywords only, so an id in the item's value never matches. */
const matchKeywords = (_value: string, search: string, keywords: string[] = []) =>
  keywords.some((keyword) => keyword.toLowerCase().includes(search.trim().toLowerCase())) ? 1 : 0;

export function OptionPicker<Value extends string | number | null>({
  trigger,
  options,
  selected,
  onSelect,
  placeholder,
  multiple = false,
  align = 'start',
  className = 'w-60',
  onSearch,
}: {
  trigger: ReactElement | PickerLook;
  options: PickerOption<Value>[];
  selected: (value: Value) => boolean;
  onSelect: (value: Value) => void;
  placeholder: string;
  multiple?: boolean;
  align?: 'start' | 'center' | 'end';
  className?: string;
  onSearch?: (query: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const toggle = (next: boolean) => {
    setOpen(next);
    if (!next) onSearch?.('');
  };
  return (
    <Popover open={open} onOpenChange={toggle}>
      {isValidElement(trigger) || trigger.variant !== 'icon' ? (
        <PopoverTrigger render={isValidElement(trigger) ? trigger : lookOf(trigger)} />
      ) : (
        <Tooltip>
          <TooltipTrigger render={<PopoverTrigger render={lookOf(trigger)} />} />
          <TooltipContent>{trigger.label}</TooltipContent>
        </Tooltip>
      )}
      <PopoverContent align={align} className={cn('p-0', className)}>
        <Command filter={matchKeywords}>
          <CommandInput placeholder={placeholder} {...(onSearch && { onValueChange: onSearch })} />
          <CommandList>
            <CommandEmpty>No results</CommandEmpty>
            <CommandGroup>
              {options.map((option) => (
                <CommandItem
                  key={String(option.value)}
                  value={String(option.value)}
                  keywords={[option.label, ...(option.keywords ?? [])]}
                  data-checked={selected(option.value)}
                  onSelect={() => {
                    onSelect(option.value);
                    if (!multiple) toggle(false);
                  }}
                >
                  {option.icon}
                  <span className="truncate">{option.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
