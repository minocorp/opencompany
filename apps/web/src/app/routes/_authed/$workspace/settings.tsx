import { createFileRoute } from '@tanstack/react-router';
import { useViewer } from '@/entities/session';
import { SettingsPage } from '@/pages/settings';

export const Route = createFileRoute('/_authed/$workspace/settings')({
  component: function SettingsRoute() {
    const { workspace } = Route.useRouteContext();
    const viewer = useViewer();
    return <SettingsPage workspace={workspace} viewer={viewer} />;
  },
});
