import { DownloadIcon, FileIcon, FileTextIcon, PlayIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { formatBytes } from '@/shared/lib';
import type { Attachment } from '../api/messages.ts';
import { fileUrl, fitWithin, isAudio, viewerKind } from '../lib/files.ts';
import { FileViewer } from './file-viewer.tsx';
import { TextAttachment } from './text-attachment.tsx';

const bounds = { width: 360, height: 280 };

const textualKinds = new Set(['text', 'markdown', 'csv']);
const isTextual = (file: Attachment) => textualKinds.has(viewerKind(file) ?? '');

function FileCard({ file, onOpen }: { file: Attachment; onOpen?: () => void }) {
  const Icon = onOpen ? FileTextIcon : FileIcon;
  const details = (
    <>
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{file.name}</span>
        <span className="block text-xs text-muted-foreground">{formatBytes(file.size)}</span>
      </span>
    </>
  );
  return (
    <div className="group/file relative flex w-72 max-w-full items-center gap-3 rounded-lg bg-muted/50 px-3 py-2 hover:bg-muted">
      {onOpen ? (
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-3 text-left after:absolute after:inset-0"
          onClick={onOpen}
        >
          {details}
        </button>
      ) : (
        <a
          href={fileUrl(file)}
          download={file.name}
          className="flex min-w-0 flex-1 items-center gap-3 after:absolute after:inset-0"
        >
          {details}
        </a>
      )}
      <Button
        variant="ghost"
        size="icon-xs"
        className="relative z-10 text-muted-foreground transition-opacity pointer-fine:opacity-0 pointer-fine:group-hover/file:opacity-100 focus-visible:opacity-100"
        render={
          <a href={fileUrl(file)} download={file.name} aria-label={`Download ${file.name}`} />
        }
      >
        <DownloadIcon />
      </Button>
    </div>
  );
}

function FileAttachment({ file, onOpen }: { file: Attachment; onOpen: () => void }) {
  if (isTextual(file)) return <TextAttachment file={file} onOpen={onOpen} />;
  if (isAudio(file))
    return (
      <div className="flex w-72 max-w-full flex-col gap-1">
        <FileCard file={file} />
        <audio src={fileUrl(file)} controls preload="none" className="w-full" />
      </div>
    );
  return <FileCard file={file} {...(viewerKind(file) && { onOpen })} />;
}

export function MessageAttachments({ attachments }: { attachments: Attachment[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (attachments.length === 0) return null;
  const media = attachments.filter((file) => {
    const kind = viewerKind(file);
    return kind === 'image' || kind === 'video';
  });
  const others = attachments.filter((file) => !media.includes(file));
  const viewable = [...media, ...others.filter((file) => viewerKind(file))];
  return (
    <div className="mt-1 flex flex-col gap-1.5">
      {media.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {media.map((file) => {
            const size = fitWithin(file, bounds);
            const video = viewerKind(file) === 'video';
            return (
              <button
                key={file.id}
                type="button"
                aria-label={`Open ${file.name}`}
                className="relative max-w-sm overflow-hidden rounded-md bg-muted"
                onClick={() => setOpenId(file.id)}
              >
                {video ? (
                  <>
                    <video
                      src={`${fileUrl(file)}#t=0.1`}
                      preload="metadata"
                      muted
                      width={size?.width ?? bounds.width}
                      height={size?.height}
                      className="block max-h-70 max-w-full bg-black object-contain"
                    />
                    <span className="absolute inset-0 m-auto flex size-12 items-center justify-center rounded-full bg-black/60 text-white">
                      <PlayIcon className="size-5 fill-current" />
                    </span>
                  </>
                ) : (
                  <img
                    src={fileUrl(file)}
                    alt={file.name}
                    loading="lazy"
                    width={size?.width}
                    height={size?.height}
                    className="block max-h-70 max-w-full object-contain"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
      {others.map((file) => (
        <FileAttachment key={file.id} file={file} onOpen={() => setOpenId(file.id)} />
      ))}
      <FileViewer files={viewable} openId={openId} onOpenChange={setOpenId} />
    </div>
  );
}
