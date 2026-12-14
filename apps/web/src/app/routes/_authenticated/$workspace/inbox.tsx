import { createFileRoute } from '@tanstack/react-router';
import { useViewer } from '@/entities/session';
import { InboxPage } from '@/pages/inbox';

export const Route = createFileRoute('/_authenticated/$workspace/inbox')({
  component: function InboxRoute() {
    const { workspace } = Route.useRouteContext();
    const viewer = useViewer();
    return <InboxPage workspace={workspace} viewer={viewer} />;
  },
});
