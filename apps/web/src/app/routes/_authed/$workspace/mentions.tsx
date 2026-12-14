import { createFileRoute } from '@tanstack/react-router';
import { useViewer } from '@/entities/session';
import { MentionsPage } from '@/pages/mentions';

export const Route = createFileRoute('/_authed/$workspace/mentions')({
  component: function MentionsRoute() {
    const { workspace } = Route.useRouteContext();
    const viewer = useViewer();
    return <MentionsPage workspace={workspace} viewer={viewer} />;
  },
});
