import { createFileRoute } from '@tanstack/react-router';
import { MentionsPage } from '@/pages/mentions';

export const Route = createFileRoute('/_authed/$workspace/mentions')({
  component: function MentionsRoute() {
    const { workspace, viewer } = Route.useRouteContext();
    return <MentionsPage workspace={workspace} viewer={viewer} />;
  },
});
