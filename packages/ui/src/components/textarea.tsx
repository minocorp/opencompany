import * as React from 'react';
import { useFieldId } from '@opencompany/ui/components/field';
import { cn } from '@opencompany/ui/lib/utils';

function Textarea({ className, id, ...props }: React.ComponentProps<'textarea'>) {
  const fieldId = useFieldId();
  return (
    <textarea
      data-slot="textarea"
      id={id ?? fieldId}
      className={cn(
        'flex field-sizing-content min-h-16 w-full rounded-lg bg-field px-2.5 py-2 text-base transition-colors placeholder:text-muted-foreground hover:bg-accent field-focus disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-1 aria-invalid:ring-destructive/60 aria-invalid:ring-inset md:text-sm',
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
