import { cn } from '@opencompany/ui/lib/utils';
import type { ProjectHealth } from '../api/projects.ts';
import { healthOf } from '../lib/status.ts';

export function HealthBadge({ health, className }: { health: ProjectHealth; className?: string }) {
  const { label, color } = healthOf(health);
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs font-medium', className)}>
      <span aria-hidden className="flex size-4 shrink-0 items-center justify-center">
        <span className="size-2 rounded-full" style={{ backgroundColor: color }} />
      </span>
      {label}
    </span>
  );
}
