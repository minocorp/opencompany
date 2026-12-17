import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Spinner } from '@opencompany/ui/components/spinner';
import { useZoomKeys, ZoomControls, type Zoom } from './zoom-controls.tsx';

GlobalWorkerOptions.workerSrc = workerUrl;

type PageSize = { width: number; height: number };

const maxWidth = 900;

function PdfPage({
  document,
  number,
  size,
  width,
}: {
  document: PDFDocumentProxy;
  number: number;
  size: PageSize;
  width: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const height = Math.round((size.height / size.width) * width);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setVisible(true);
        observer.disconnect();
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = canvas.current;
    if (!visible || !element) return;
    let cancel = () => {};
    void document.getPage(number).then((page) => {
      const scale = (width / size.width) * window.devicePixelRatio;
      const viewport = page.getViewport({ scale });
      element.width = Math.floor(viewport.width);
      element.height = Math.floor(viewport.height);
      const task = page.render({ canvas: element, viewport });
      cancel = () => task.cancel();
      task.promise.catch(() => {});
    });
    return () => cancel();
  }, [document, number, size.width, visible, width]);

  return (
    <canvas
      ref={canvas}
      aria-label={`Page ${number}`}
      style={{ width, height }}
      className="shrink-0 bg-white shadow-dialog"
    />
  );
}

const zoomLevels = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

export function PdfDocument({ url, name }: { url: string; name: string }) {
  const container = useRef<HTMLDivElement>(null);
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [sizes, setSizes] = useState<PageSize[]>([]);
  const [failed, setFailed] = useState(false);
  const [available, setAvailable] = useState(0);
  const [level, setLevel] = useState(zoomLevels.indexOf(1));
  const scale = zoomLevels[level] ?? 1;
  const width = Math.round(Math.min(maxWidth, available) * scale);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setAvailable(Math.floor(entry.contentRect.width) - 32);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const task = getDocument({ url, withCredentials: true });
    let active = true;
    void task.promise
      .then(async (pdf) => {
        const pages = await Promise.all(
          Array.from({ length: pdf.numPages }, (_, index) => pdf.getPage(index + 1)),
        );
        if (!active) return;
        setSizes(
          pages.map((page) => {
            const { width, height } = page.getViewport({ scale: 1 });
            return { width, height };
          }),
        );
        setDocument(pdf);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      void task.destroy();
    };
  }, [url]);

  const zoom: Zoom = {
    percent: Math.round(scale * 100),
    zoomIn: () => setLevel((current) => Math.min(zoomLevels.length - 1, current + 1)),
    zoomOut: () => setLevel((current) => Math.max(0, current - 1)),
    reset: () => setLevel(zoomLevels.indexOf(1)),
    canZoomIn: level < zoomLevels.length - 1,
    canZoomOut: level > 0,
  };
  useZoomKeys(zoom);

  const onWheel = useEffectEvent((event: WheelEvent) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    if (event.deltaY < 0) zoom.zoomIn();
    else zoom.zoomOut();
  });

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const listener = (event: WheelEvent) => onWheel(event);
    element.addEventListener('wheel', listener, { passive: false });
    return () => element.removeEventListener('wheel', listener);
  }, []);

  return (
    <div className="flex size-full flex-col">
      <div ref={container} role="region" aria-label={name} className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto flex w-max min-w-full flex-col items-center gap-4 px-4 pb-4">
          {failed && <p className="mt-24 text-sm text-white/70">This PDF couldn’t be opened.</p>}
          {!failed && !document && <Spinner className="mt-24 size-6 text-white/70" />}
          {document &&
            width > 0 &&
            sizes.map((size, index) => (
              <PdfPage
                key={index}
                document={document}
                number={index + 1}
                size={size}
                width={width}
              />
            ))}
        </div>
      </div>
      {document && <ZoomControls zoom={zoom} resetLabel="Reset zoom" />}
    </div>
  );
}
