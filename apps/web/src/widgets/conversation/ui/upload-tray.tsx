import { CircleAlertIcon, FileIcon, XIcon } from 'lucide-react';
import { Spinner } from '@opencompany/ui/components/spinner';
import { cn } from '@opencompany/ui/lib/utils';
import type { Upload } from '../model/uploads.ts';

export function UploadTray({
  items,
  onRemove,
}: {
  items: Upload[];
  onRemove: (key: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <ul aria-label="Attachments" className="flex flex-wrap gap-2 px-1.5 pt-1.5">
      {items.map((item) => (
        <li
          key={item.key}
          title={item.error ?? item.name}
          className={cn(
            'group/upload relative flex h-14 max-w-56 items-center gap-2 rounded-lg bg-muted pr-3',
            item.preview ? 'w-14 pr-0' : 'pl-3',
            item.status === 'failed' && 'ring-1 ring-destructive/50',
          )}
        >
          {item.preview ? (
            <img src={item.preview} alt={item.name} className="size-full rounded-md object-cover" />
          ) : (
            <>
              <FileIcon className="size-5 shrink-0 text-muted-foreground" />
              <span className="truncate text-xs">{item.name}</span>
            </>
          )}
          {item.status === 'uploading' && (
            <span className="absolute inset-0 flex items-center justify-center rounded-md bg-background/60">
              <Spinner />
            </span>
          )}
          {item.status === 'failed' && (
            <span className="absolute inset-0 flex items-center justify-center rounded-md bg-background/70 text-destructive">
              <CircleAlertIcon className="size-5" />
            </span>
          )}
          <button
            type="button"
            aria-label={`Remove ${item.name}`}
            onClick={() => onRemove(item.key)}
            className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-foreground/60 text-background transition-opacity pointer-fine:opacity-0 pointer-fine:group-hover/upload:opacity-100 hover:bg-foreground/80 focus-visible:opacity-100"
          >
            <XIcon className="size-3" />
          </button>
        </li>
      ))}
    </ul>
  );
}
