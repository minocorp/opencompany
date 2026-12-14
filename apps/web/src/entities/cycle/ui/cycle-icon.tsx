import { cn } from '@opencompany/ui/lib/utils';
import type { CyclePhase } from '../lib/cycle.ts';

export function CycleIcon({
  phase,
  progress = 0,
  className,
}: {
  phase: CyclePhase;
  progress?: number;
  className?: string;
}) {
  const share = phase === 'past' ? 1 : phase === 'upcoming' ? 0 : Math.max(progress, 0.08);
  const circumference = 2 * Math.PI * 3;
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={cn('size-4 shrink-0', className)}>
      <circle
        cx="8"
        cy="8"
        r="6.25"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray={phase === 'upcoming' ? '2 2.2' : undefined}
        className="text-muted-foreground"
      />
      {share > 0 && (
        <circle
          cx="8"
          cy="8"
          r="3"
          fill="none"
          stroke="currentColor"
          strokeWidth="6"
          strokeDasharray={`${share * circumference} ${circumference}`}
          transform="rotate(-90 8 8)"
          className={phase === 'past' ? 'text-muted-foreground' : 'text-primary'}
        />
      )}
    </svg>
  );
}
