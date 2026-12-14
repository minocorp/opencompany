import { createFileRoute } from '@tanstack/react-router';
import { useViewer } from '@/entities/session';
import { CallsPage } from '@/pages/calls';

export const Route = createFileRoute('/_authenticated/$workspace/calls')({
  component: function CallsRoute() {
    const { workspace } = Route.useRouteContext();
    return <CallsPage workspace={workspace} viewer={useViewer()} />;
  },
});
