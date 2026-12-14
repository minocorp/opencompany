import { createFileRoute } from '@tanstack/react-router';
import { ProjectsPage } from '@/pages/projects';

export const Route = createFileRoute('/_authenticated/$workspace/projects')({
  component: function ProjectsRoute() {
    const { workspace } = Route.useRouteContext();
    return <ProjectsPage workspace={workspace} />;
  },
});
