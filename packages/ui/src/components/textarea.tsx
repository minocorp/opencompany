import * as React from 'react';
import { cn } from 'cn';

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'flex field-sizing-content min-h-16 w-full rounded-lg border border-transparent bg-field px-2.5 py-2 text-base transition-colors placeholder:text-muted-foreground hover:bg-accent focus-visible:border-transparent focus-visible:outline-2 focus-visible:outline-offset-0 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive/60 md:text-sm',
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
