import { MinusIcon, PlusIcon } from 'lucide-react';
import { useEffect, useEffectEvent } from 'react';
import { Button } from '@opencompany/ui/components/button';

export type Zoom = {
  percent: number;
  zoomIn: () => void;
  zoomOut: () => void;
  reset: () => void;
  canZoomIn: boolean;
  canZoomOut: boolean;
};

export function useZoomKeys(zoom: Zoom) {
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
      return;
    if (event.key === '+' || event.key === '=') zoom.zoomIn();
    else if (event.key === '-' || event.key === '_') zoom.zoomOut();
    else if (event.key === '0') zoom.reset();
    else return;
    event.preventDefault();
  });
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}

const control = 'rounded-full text-white hover:bg-white/15 hover:text-white disabled:opacity-40';

export function ZoomControls({ zoom, resetLabel }: { zoom: Zoom; resetLabel: string }) {
  return (
    <div className="flex h-14 shrink-0 items-center justify-center">
      <div className="flex items-center gap-0.5 rounded-full bg-black/70 p-1 text-white shadow-lg ring-1 ring-white/10 backdrop-blur">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Zoom out"
          className={control}
          disabled={!zoom.canZoomOut}
          onClick={zoom.zoomOut}
        >
          <MinusIcon />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          aria-label={resetLabel}
          className={`${control} min-w-14 text-xs tabular-nums`}
          onClick={zoom.reset}
        >
          {zoom.percent}%
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Zoom in"
          className={control}
          disabled={!zoom.canZoomIn}
          onClick={zoom.zoomIn}
        >
          <PlusIcon />
        </Button>
      </div>
    </div>
  );
}
