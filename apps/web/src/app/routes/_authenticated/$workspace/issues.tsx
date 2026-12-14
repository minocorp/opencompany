import { createFileRoute } from '@tanstack/react-router';
import { useViewer } from '@/entities/session';
import { MyIssuesPage } from '@/pages/my-issues';

export const Route = createFileRoute('/_authenticated/$workspace/issues')({
  component: function MyIssuesRoute() {
    const { workspace } = Route.useRouteContext();
    const viewer = useViewer();
    return <MyIssuesPage workspace={workspace} viewer={viewer} />;
  },
});
