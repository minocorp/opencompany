import { FileTextIcon } from 'lucide-react';
import { cn } from '@opencompany/ui/lib/utils';
import type { DocumentSummary } from '../api/documents.ts';

export function DocumentIcon({
  document,
  className,
}: {
  document: Pick<DocumentSummary, 'icon'>;
  className?: string;
}) {
  if (document.icon)
    return (
      <span
        aria-hidden
        className={cn(
          'inline-flex size-4 shrink-0 items-center justify-center leading-none',
          className,
        )}
      >
        {document.icon}
      </span>
    );
  return (
    <FileTextIcon aria-hidden className={cn('size-4 shrink-0 text-muted-foreground', className)} />
  );
}
