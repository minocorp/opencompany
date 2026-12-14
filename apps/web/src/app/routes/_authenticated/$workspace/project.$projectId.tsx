import { createFileRoute } from '@tanstack/react-router';
import { useViewer } from '@/entities/session';
import { ProjectPage } from '@/pages/project';

export const Route = createFileRoute('/_authenticated/$workspace/project/$projectId')({
  component: function ProjectRoute() {
    const { workspace } = Route.useRouteContext();
    const { projectId } = Route.useParams();
    const viewer = useViewer();
    return (
      <ProjectPage key={projectId} workspace={workspace} viewer={viewer} projectId={projectId} />
    );
  },
});
