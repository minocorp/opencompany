import { Badge } from '@opencompany/ui/components/badge';
import type { ProjectHealth } from '../api/projects.ts';
import { healthOf } from '../lib/status.ts';

export function HealthBadge({ health, className }: { health: ProjectHealth; className?: string }) {
  const { label, tone } = healthOf(health);
  return (
    <Badge variant={tone} {...(className && { className })}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {label}
    </Badge>
  );
}
