import { useQuery } from '@tanstack/react-query';
import { OptionPicker } from '@/shared/ui';
import { projectsQuery } from '../api/projects.ts';
import { ProjectIcon } from './project-icon.tsx';

export function ProjectPicker({
  workspaceId,
  value,
  onChange,
}: {
  workspaceId: string;
  value: string | null;
  onChange: (projectId: string | null) => void;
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
      trigger={{
        label: current?.name ?? 'Project',
        icon: <ProjectIcon status={current?.status ?? 'planned'} />,
        muted: !current,
      }}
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
