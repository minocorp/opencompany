import { useEffect, useEffectEvent, useRef, useState, type PointerEvent } from 'react';
import { cn } from '@opencompany/ui/lib/utils';
import type { Attachment } from '../api/messages.ts';
import { fileUrl } from '../lib/files.ts';
import { ViewerBackdrop } from './viewer-backdrop.tsx';
import { useZoomKeys, ZoomControls, type Zoom } from './zoom-controls.tsx';

type View = { scale: number; x: number; y: number };
type Size = { width: number; height: number };

const maxScale = 8;
const step = 1.5;

export function ImageZoom({ file, onDismiss }: { file: Attachment; onDismiss: () => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointerX: number; pointerY: number; moved: boolean } | null>(null);
  const [box, setBox] = useState<Size>({ width: 0, height: 0 });
  const [natural, setNatural] = useState<Size | null>(
    file.width && file.height ? { width: file.width, height: file.height } : null,
  );
  const [view, setView] = useState<View | null>(null);
  const [dragging, setDragging] = useState(false);
  const [smooth, setSmooth] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setBox({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const fit =
    natural && box.width > 0
      ? Math.min(1, box.width / natural.width, box.height / natural.height)
      : 1;
  const current = view ?? { scale: fit, x: 0, y: 0 };

  const bounded = (next: View): View | null => {
    if (!natural || next.scale <= fit + 0.001) return null;
    const scale = Math.min(maxScale, next.scale);
    const overflowX = Math.max(0, (natural.width * scale - box.width) / 2);
    const overflowY = Math.max(0, (natural.height * scale - box.height) / 2);
    return {
      scale,
      x: Math.max(-overflowX, Math.min(overflowX, next.x)),
      y: Math.max(-overflowY, Math.min(overflowY, next.y)),
    };
  };

  const zoomTo = (scale: number, point = { x: 0, y: 0 }, animate = true) => {
    setSmooth(animate);
    setView((previous) => {
      const from = previous ?? { scale: fit, x: 0, y: 0 };
      const target = Math.max(fit, Math.min(maxScale, scale));
      const ratio = target / from.scale;
      return bounded({
        scale: target,
        x: point.x - (point.x - from.x) * ratio,
        y: point.y - (point.y - from.y) * ratio,
      });
    });
  };

  const pointFrom = (clientX: number, clientY: number) => {
    const rect = stage.current!.getBoundingClientRect();
    return { x: clientX - rect.left - rect.width / 2, y: clientY - rect.top - rect.height / 2 };
  };

  const onWheel = useEffectEvent((event: WheelEvent) => {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      zoomTo(
        current.scale * Math.exp(-event.deltaY * 0.01),
        pointFrom(event.clientX, event.clientY),
        false,
      );
    } else if (view) {
      event.preventDefault();
      setSmooth(false);
      setView((previous) =>
        previous
          ? bounded({ ...previous, x: previous.x - event.deltaX, y: previous.y - event.deltaY })
          : null,
      );
    }
  });

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const listener = (event: WheelEvent) => onWheel(event);
    element.addEventListener('wheel', listener, { passive: false });
    return () => element.removeEventListener('wheel', listener);
  }, []);

  const zoom: Zoom = {
    percent: Math.round(current.scale * 100),
    zoomIn: () => zoomTo(current.scale * step),
    zoomOut: () => zoomTo(current.scale / step),
    reset: () => (view ? zoomTo(fit) : zoomTo(Math.max(1, fit * 2))),
    canZoomIn: current.scale < maxScale,
    canZoomOut: view !== null,
  };
  useZoomKeys(zoom);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    drag.current = { pointerX: event.clientX, pointerY: event.clientY, moved: false };
    if (view) event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || !view) return;
    const deltaX = event.clientX - start.pointerX;
    const deltaY = event.clientY - start.pointerY;
    if (!start.moved && Math.hypot(deltaX, deltaY) < 3) return;
    start.moved = true;
    start.pointerX = event.clientX;
    start.pointerY = event.clientY;
    setDragging(true);
    setSmooth(false);
    setView((previous) =>
      previous ? bounded({ ...previous, x: previous.x + deltaX, y: previous.y + deltaY }) : null,
    );
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    const moved = drag.current?.moved ?? false;
    drag.current = null;
    setDragging(false);
    if (!moved && !view && event.target === event.currentTarget) onDismiss();
  }

  if (failed)
    return (
      <ViewerBackdrop onDismiss={onDismiss}>
        <p className="text-sm text-white/70">This image couldn’t be opened.</p>
      </ViewerBackdrop>
    );

  return (
    <div className="flex size-full flex-col">
      <div
        ref={stage}
        role="presentation"
        className={cn(
          'relative min-h-0 flex-1 touch-none overflow-hidden select-none',
          view && (dragging ? 'cursor-grabbing' : 'cursor-grab'),
        )}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onDoubleClick={(event) =>
          view ? zoomTo(fit) : zoomTo(Math.max(1, fit * 2), pointFrom(event.clientX, event.clientY))
        }
      >
        <img
          src={fileUrl(file)}
          alt={file.name}
          draggable={false}
          onError={() => setFailed(true)}
          onLoad={(event) =>
            setNatural({
              width: event.currentTarget.naturalWidth,
              height: event.currentTarget.naturalHeight,
            })
          }
          style={{
            width: natural?.width,
            height: natural?.height,
            transform: `translate(-50%, -50%) translate(${current.x}px, ${current.y}px) scale(${current.scale})`,
          }}
          className={cn(
            'absolute top-1/2 left-1/2 max-w-none origin-center rounded-sm shadow-dialog',
            !natural && 'invisible',
            !view && 'cursor-zoom-in',
            smooth && !dragging && 'transition-transform duration-200 ease-out',
          )}
        />
      </div>
      {natural && <ZoomControls zoom={zoom} resetLabel={view ? 'Fit to screen' : 'Zoom in'} />}
    </div>
  );
}
