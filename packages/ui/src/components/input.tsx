import * as React from 'react';
import { Input as InputPrimitive } from '@base-ui/react/input';
import { useFieldId } from '@opencompany/ui/components/field';
import { cn } from '@opencompany/ui/lib/utils';

function Input({ className, type, id, ...props }: React.ComponentProps<'input'>) {
  const fieldId = useFieldId();
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      id={id ?? fieldId}
      className={cn(
        'h-8 w-full min-w-0 rounded-lg bg-field px-2.5 py-1 text-base transition-colors file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground hover:bg-accent field-focus disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-1 aria-invalid:ring-destructive/60 aria-invalid:ring-inset md:text-sm',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
