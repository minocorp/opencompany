import { DownloadIcon, FileIcon } from 'lucide-react';
import { formatBytes } from '@/shared/lib';
import type { Attachment } from '../api/messages.ts';
import { fileUrl, fitWithin, isPreviewable } from '../lib/files.ts';

const bounds = { width: 360, height: 280 };

export function MessageAttachments({ attachments }: { attachments: Attachment[] }) {
  if (attachments.length === 0) return null;
  const images = attachments.filter(isPreviewable);
  const others = attachments.filter((attachment) => !isPreviewable(attachment));
  return (
    <div className="mt-1 flex flex-col gap-1.5">
      {images.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {images.map((image) => {
            const size = fitWithin(image, bounds);
            return (
              <a
                key={image.id}
                href={fileUrl(image)}
                target="_blank"
                rel="noreferrer"
                className="max-w-full overflow-hidden rounded-md border bg-muted"
              >
                <img
                  src={fileUrl(image)}
                  alt={image.name}
                  loading="lazy"
                  width={size?.width}
                  height={size?.height}
                  className="block h-auto max-h-70 w-auto max-w-full object-contain"
                />
              </a>
            );
          })}
        </div>
      )}
      {others.map((file) => (
        <a
          key={file.id}
          href={fileUrl(file)}
          download={file.name}
          className="group/file flex w-fit max-w-full items-center gap-3 rounded-md border px-3 py-2 hover:bg-muted/60"
        >
          <FileIcon className="size-5 shrink-0 text-muted-foreground" />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">{file.name}</span>
            <span className="block text-xs text-muted-foreground">{formatBytes(file.size)}</span>
          </span>
          <DownloadIcon className="size-4 shrink-0 text-muted-foreground opacity-0 group-hover/file:opacity-100" />
        </a>
      ))}
    </div>
  );
}
