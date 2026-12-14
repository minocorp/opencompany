import { cn } from '@opencompany/ui/lib/utils';

export function ProgressRing({ value, className }: { value: number; className?: string }) {
  const circumference = 2 * Math.PI * 6;
  const share = Math.min(Math.max(value, 0), 1);
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={cn('size-4 shrink-0 -rotate-90', className)}>
      <circle cx="8" cy="8" r="6" fill="none" strokeWidth="2" className="stroke-muted" />
      {share > 0 && (
        <circle
          cx="8"
          cy="8"
          r="6"
          fill="none"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray={`${share * circumference} ${circumference}`}
          className="stroke-primary"
        />
      )}
    </svg>
  );
}
