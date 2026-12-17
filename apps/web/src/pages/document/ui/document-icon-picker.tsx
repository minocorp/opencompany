import { SmilePlusIcon } from 'lucide-react';
import { Button } from '@opencompany/ui/components/button';
import { cn } from '@opencompany/ui/lib/utils';
import type { DocumentSummary } from '@/entities/document';
import { useUpdateDocument } from '@/features/manage-document';
import { EmojiPopover } from '@/shared/ui';

/** Shown on hover with a mouse, always on a touch screen. */
const reveal =
  'pointer-fine:opacity-0 pointer-fine:group-hover/heading:opacity-100 focus-visible:opacity-100';

/** Sits in the group that wraps the title, which is `group/heading relative`. */
export function DocumentIconPicker({ document }: { document: DocumentSummary }) {
  const update = useUpdateDocument();
  const pick = (icon: string) => update(document, { icon });
  if (!document.icon)
    return (
      <EmojiPopover
        align="start"
        onPick={pick}
        trigger={
          <Button
            size="sm"
            variant="ghost"
            className={cn('absolute bottom-full -ml-2.5 mb-1 w-fit text-muted-foreground', reveal)}
          >
            <SmilePlusIcon /> Add icon
          </Button>
        }
      />
    );
  return (
    <div className="-ml-2 flex items-center gap-1">
      <EmojiPopover
        align="start"
        onPick={pick}
        trigger={
          <button
            type="button"
            aria-label="Change icon"
            className="rounded-lg p-2 text-2xl leading-none hover:bg-muted"
          >
            {document.icon}
          </button>
        }
      />
      <Button
        size="xs"
        variant="ghost"
        className={cn('text-muted-foreground', reveal)}
        onClick={() => update(document, { icon: null })}
      >
        Remove
      </Button>
    </div>
  );
}
