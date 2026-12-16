import { useState, type ReactElement, type ReactNode } from 'react';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@opencompany/ui/components/command';
import { Popover, PopoverContent, PopoverTrigger } from '@opencompany/ui/components/popover';

type PickerOption<Value> = {
  value: Value;
  label: string;
  icon?: ReactNode;
  keywords?: string[];
};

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
  trigger: ReactElement;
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
      <PopoverTrigger render={trigger} />
      <PopoverContent align={align} className={`${className} p-0`}>
        <Command>
          <CommandInput placeholder={placeholder} {...(onSearch && { onValueChange: onSearch })} />
          <CommandList>
            <CommandEmpty>No results</CommandEmpty>
            <CommandGroup>
              {options.map((option) => (
                <CommandItem
                  key={String(option.value)}
                  value={`${String(option.value)} ${option.label}`}
                  keywords={option.keywords ?? [option.label]}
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
