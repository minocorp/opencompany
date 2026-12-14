import { ChevronLeftIcon, ChevronRightIcon, DownloadIcon, XIcon } from 'lucide-react';
import { lazy, Suspense, type ReactNode } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@opencompany/ui/components/dialog';
import { Spinner } from '@opencompany/ui/components/spinner';
import { formatBytes } from '@/shared/lib';
import type { Attachment } from '../api/messages.ts';
import { fileUrl, viewerKind } from '../lib/files.ts';
import { useCodeLanguage } from '../model/code-language.ts';
import { ImageZoom } from './image-zoom.tsx';
import { LanguageMenu } from './language-menu.tsx';

const PdfDocument = lazy(() =>
  import('./pdf-document.tsx').then(({ PdfDocument }) => ({ default: PdfDocument })),
);

const TextDocument = lazy(() =>
  import('./text-document.tsx').then(({ TextDocument }) => ({ default: TextDocument })),
);

const barButton = 'text-white/80 hover:bg-white/10 hover:text-white';
const sideButton =
  'absolute top-1/2 z-10 -translate-y-1/2 rounded-full bg-white/10 text-white backdrop-blur hover:bg-white/20 hover:text-white';

function Backdrop({ onDismiss, children }: { onDismiss: () => void; children: ReactNode }) {
  return (
    <div
      role="presentation"
      className="flex size-full items-center justify-center pb-6"
      onClick={(event) => event.target === event.currentTarget && onDismiss()}
    >
      {children}
    </div>
  );
}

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
      <Backdrop onDismiss={onDismiss}>
        <video
          key={file.id}
          src={fileUrl(file)}
          controls
          autoPlay
          className="max-h-full max-w-full rounded-md shadow-2xl"
        />
      </Backdrop>
    );
  if (kind === 'pdf')
    return (
      <Suspense fallback={<Backdrop onDismiss={onDismiss}>{loading}</Backdrop>}>
        <PdfDocument key={file.id} url={fileUrl(file)} name={file.name} />
      </Suspense>
    );
  if (kind)
    return (
      <Suspense fallback={<Backdrop onDismiss={onDismiss}>{loading}</Backdrop>}>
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
        showCloseButton={false}
        onKeyDown={(event) => {
          if (!many || event.target instanceof HTMLVideoElement) return;
          if (event.key === 'ArrowLeft') step(-1);
          if (event.key === 'ArrowRight') step(1);
        }}
        className="top-0 left-0 flex h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none bg-black/80 p-0 text-white ring-0 backdrop-blur-sm data-open:zoom-in-100 data-closed:zoom-out-100 sm:max-w-none"
      >
        {file && (
          <>
            <header className="flex h-14 shrink-0 items-center gap-3 pr-3 pl-5">
              <div className="min-w-0">
                <DialogTitle className="truncate text-sm font-medium text-white">
                  {file.name}
                </DialogTitle>
                <p className="text-xs text-white/60">
                  {formatBytes(file.size)}
                  {many && ` · ${index + 1} of ${files.length}`}
                </p>
              </div>
              <span className="flex-1" />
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
              className="relative min-h-0 flex-1 px-16"
              onClick={(event) => event.target === event.currentTarget && close()}
            >
              <FileView file={file} onDismiss={close} />
              {many && (
                <>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Previous file"
                    className={`${sideButton} left-4`}
                    onClick={() => step(-1)}
                  >
                    <ChevronLeftIcon />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Next file"
                    className={`${sideButton} right-4`}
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
