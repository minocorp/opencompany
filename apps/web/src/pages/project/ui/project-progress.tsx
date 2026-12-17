import { Progress } from '@opencompany/ui/components/progress';
import type { Project } from '@/entities/project';
import { Section } from '@/shared/ui';

export function ProjectProgress({ project }: { project: Project }) {
  const { scope, started, completed } = project;
  return (
    <Section
      title="Progress"
      action={
        <span className="text-sm text-muted-foreground tabular-nums">
          {scope === 0 ? 0 : Math.round((completed / scope) * 100)}%
        </span>
      }
    >
      <Progress
        value={completed}
        started={started}
        max={Math.max(scope, 1)}
        aria-label="Project progress"
      />
      <p className="text-xs text-muted-foreground tabular-nums">
        {scope === 0 ? 'No issues yet' : `${completed} of ${scope} done · ${started} in progress`}
      </p>
    </Section>
  );
}
