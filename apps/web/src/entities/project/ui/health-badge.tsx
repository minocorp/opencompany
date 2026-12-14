import { cn } from '@opencompany/ui/lib/utils';
import type { ProjectHealth } from '../api/projects.ts';
import { healthOf } from '../lib/status.ts';

export function HealthBadge({ health, className }: { health: ProjectHealth; className?: string }) {
  const { label, color } = healthOf(health);
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-medium', className)}>
      <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: color }} />
      {label}
    </span>
  );
}
