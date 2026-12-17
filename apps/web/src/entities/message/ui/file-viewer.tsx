import { ChevronLeftIcon, ChevronRightIcon, DownloadIcon, XIcon } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@opencompany/ui/components/dialog';
import { Spinner } from '@opencompany/ui/components/spinner';
import { formatBytes } from '@/shared/lib';
import type { Attachment } from '../api/messages.ts';
import { fileUrl, viewerKind } from '../lib/files.ts';
import { useCodeLanguage } from '../model/code-language.ts';
import { ImageZoom } from './image-zoom.tsx';
import { LanguageMenu } from './language-menu.tsx';
import { ViewerBackdrop } from './viewer-backdrop.tsx';

const PdfDocument = lazy(() =>
  import('./pdf-document.tsx').then(({ PdfDocument }) => ({ default: PdfDocument })),
);

const TextDocument = lazy(() =>
  import('./text-document.tsx').then(({ TextDocument }) => ({ default: TextDocument })),
);

const barButton = 'text-white/80 hover:bg-white/10 hover:text-white';
const sideButton =
  'absolute top-1/2 z-10 -translate-y-1/2 rounded-full bg-white/10 text-white backdrop-blur hover:bg-white/20 hover:text-white';

function ViewerLanguage({ file }: { file: Attachment }) {
  const [language, setLanguage] = useCodeLanguage(file);
  return <LanguageMenu language={language} onChange={setLanguage} className={barButton} />;
}

function FileView({ file, onDismiss }: { file: Attachment; onDismiss: () => void }) {
  const kind = viewerKind(file);
  const loading = <Spinner className="size-6 text-white/70" />;
  if (kind === 'image') return <ImageZoom key={file.id} file={file} onDismiss={onDismiss} />;
  if (kind === 'video')
    return (
      <ViewerBackdrop onDismiss={onDismiss}>
        <video
          key={file.id}
          src={fileUrl(file)}
          controls
          autoPlay
          className="max-h-full max-w-full rounded-md shadow-dialog"
        />
      </ViewerBackdrop>
    );
  if (kind === 'pdf')
    return (
      <Suspense fallback={<ViewerBackdrop onDismiss={onDismiss}>{loading}</ViewerBackdrop>}>
        <PdfDocument key={file.id} url={fileUrl(file)} name={file.name} />
      </Suspense>
    );
  if (kind)
    return (
      <Suspense fallback={<ViewerBackdrop onDismiss={onDismiss}>{loading}</ViewerBackdrop>}>
        <TextDocument key={file.id} file={file} kind={kind} onDismiss={onDismiss} />
      </Suspense>
    );
  return null;
}

export function FileViewer({
  files,
  openId,
  onOpenChange,
}: {
  files: Attachment[];
  openId: string | null;
  onOpenChange: (fileId: string | null) => void;
}) {
  const index = files.findIndex(({ id }) => id === openId);
  const file = files[index];
  const many = files.length > 1;
  const step = (offset: number) => {
    const next = files[(index + offset + files.length) % files.length];
    if (next) onOpenChange(next.id);
  };
  const close = () => onOpenChange(null);

  return (
    <Dialog open={Boolean(file)} onOpenChange={(open) => !open && close()}>
      <DialogContent
        variant="fullscreen"
        showCloseButton={false}
        onKeyDown={(event) => {
          if (!many || event.target instanceof HTMLVideoElement) return;
          if (event.key === 'ArrowLeft') step(-1);
          if (event.key === 'ArrowRight') step(1);
        }}
        className="flex flex-col gap-0 bg-black/80 p-0 text-white backdrop-blur-sm"
      >
        {file && (
          <>
            <header className="flex h-14 shrink-0 items-center gap-3 pr-3 pl-5">
              <div className="min-w-0 flex-1">
                <DialogTitle className="truncate text-sm font-medium text-white">
                  {file.name}
                </DialogTitle>
                <p className="text-xs text-white/60">
                  {formatBytes(file.size)}
                  {many && ` · ${index + 1} of ${files.length}`}
                </p>
              </div>
              {viewerKind(file) === 'text' && <ViewerLanguage key={file.id} file={file} />}
              <Button
                variant="ghost"
                size="icon-sm"
                className={barButton}
                render={<a href={fileUrl(file)} download={file.name} aria-label="Download" />}
              >
                <DownloadIcon />
              </Button>
              <DialogClose
                render={
                  <Button variant="ghost" size="icon-sm" className={barButton} aria-label="Close" />
                }
              >
                <XIcon />
              </DialogClose>
            </header>
            <div
              role="presentation"
              className="relative min-h-0 flex-1 px-4 sm:px-16"
              onClick={(event) => event.target === event.currentTarget && close()}
            >
              <FileView file={file} onDismiss={close} />
              {many && (
                <>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Previous file"
                    className={`${sideButton} left-2 sm:left-4`}
                    onClick={() => step(-1)}
                  >
                    <ChevronLeftIcon />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Next file"
                    className={`${sideButton} right-2 sm:right-4`}
                    onClick={() => step(1)}
                  >
                    <ChevronRightIcon />
                  </Button>
                </>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
