import { useQuery } from '@tanstack/react-query';
import { Button } from '@opencompany/ui/components/button';
import { cn } from '@opencompany/ui/lib/utils';
import { OptionPicker } from '@/shared/ui';
import { projectsQuery } from '../api/projects.ts';
import { ProjectIcon } from './project-icon.tsx';

export function ProjectPicker({
  workspaceId,
  value,
  onChange,
  className,
}: {
  workspaceId: string;
  value: string | null;
  onChange: (projectId: string | null) => void;
  className?: string;
}) {
  const { data: projects = [] } = useQuery(projectsQuery(workspaceId));
  const current = projects.find(({ id }) => id === value);
  const choices = projects.filter(
    (project) =>
      project.id === value || (project.status !== 'completed' && project.status !== 'canceled'),
  );
  return (
    <OptionPicker<string | null>
      placeholder="Move to project…"
      trigger={
        <Button
          variant="ghost"
          size="sm"
          className={cn('h-8 w-full justify-start gap-2 px-2 font-normal', className)}
        >
          <ProjectIcon status={current?.status ?? 'planned'} />
          <span className={cn('truncate', !current && 'text-muted-foreground')}>
            {current?.name ?? 'Project'}
          </span>
        </Button>
      }
      options={[
        { value: null, label: 'No project' },
        ...choices.map((project) => ({
          value: project.id,
          label: project.name,
          icon: <ProjectIcon status={project.status} />,
        })),
      ]}
      selected={(projectId) => projectId === value}
      onSelect={onChange}
    />
  );
}
