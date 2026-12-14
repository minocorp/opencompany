import { SmilePlusIcon } from 'lucide-react';
import { Button } from '@opencompany/ui/components/button';
import type { DocumentSummary } from '@/entities/document';
import { useUpdateDocument } from '@/features/manage-document';
import { EmojiPopover } from '@/shared/ui';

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
            className="w-fit text-muted-foreground opacity-0 group-hover/heading:opacity-100 focus-visible:opacity-100"
          >
            <SmilePlusIcon /> Add icon
          </Button>
        }
      />
    );
  return (
    <div className="flex items-end gap-1">
      <EmojiPopover
        align="start"
        onPick={pick}
        trigger={
          <button
            type="button"
            aria-label="Change icon"
            className="rounded-lg p-1 text-5xl leading-none hover:bg-muted"
          >
            {document.icon}
          </button>
        }
      />
      <Button
        size="xs"
        variant="ghost"
        className="text-muted-foreground opacity-0 group-hover/heading:opacity-100 focus-visible:opacity-100"
        onClick={() => update(document, { icon: null })}
      >
        Remove
      </Button>
    </div>
  );
}
