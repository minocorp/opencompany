import { Checkbox as CheckboxPrimitive } from '@base-ui/react/checkbox';
import { CheckIcon } from 'lucide-react';
import { cn } from '@opencompany/ui/lib/utils';
import { useFieldId } from '@opencompany/ui/components/field';

function Checkbox({ className, id, ...props }: CheckboxPrimitive.Root.Props) {
  const fieldId = useFieldId();
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      id={id ?? fieldId}
      className={cn(
        'peer relative inline-flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-control bg-background transition-colors after:absolute after:-inset-1.5 disabled:cursor-not-allowed disabled:opacity-50 data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground dark:bg-transparent dark:data-checked:bg-primary',
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="flex items-center justify-center text-current"
      >
        <CheckIcon className="size-3" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };
