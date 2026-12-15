import type { Project } from '@/entities/project';
import { Section } from '@/shared/ui';

export function ProjectProgress({ project }: { project: Project }) {
  const { scope, started, completed } = project;
  const percent = (count: number) => (scope === 0 ? 0 : (count / scope) * 100);
  return (
    <Section
      title="Progress"
      action={
        <span className="text-sm text-muted-foreground tabular-nums">
          {Math.round(percent(completed))}%
        </span>
      }
    >
      <div className="flex h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="bg-primary" style={{ width: `${percent(completed)}%` }} />
        <div className="bg-status-progress" style={{ width: `${percent(started)}%` }} />
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">
        {scope === 0 ? 'No issues yet' : `${completed} of ${scope} done · ${started} in progress`}
      </p>
    </Section>
  );
}
