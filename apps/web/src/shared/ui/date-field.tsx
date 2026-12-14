import { CalendarIcon, XIcon } from 'lucide-react';
import { Button } from '@opencompany/ui/components/button';
import { Input } from '@opencompany/ui/components/input';
import { Popover, PopoverContent, PopoverTrigger } from '@opencompany/ui/components/popover';
import { cn } from '@opencompany/ui/lib/utils';
import { formatDueDate } from '../lib/format.ts';

export function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  return (
    <div className="flex items-center">
      <Popover>
        <PopoverTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 flex-1 justify-start gap-2 px-2 font-normal"
            />
          }
        >
          <CalendarIcon className="size-4 text-muted-foreground" />
          <span className={cn(!value && 'text-muted-foreground')}>
            {value ? formatDueDate(value) : label}
          </span>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto">
          <Input
            type="date"
            aria-label={label}
            value={value ?? ''}
            onChange={(event) => onChange(event.target.value || null)}
          />
        </PopoverContent>
      </Popover>
      {value && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={`Clear ${label.toLowerCase()}`}
          onClick={() => onChange(null)}
        >
          <XIcon />
        </Button>
      )}
    </div>
  );
}
