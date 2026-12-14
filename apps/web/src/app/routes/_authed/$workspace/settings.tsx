import { createFileRoute } from '@tanstack/react-router';
import { SettingsPage } from '@/pages/settings';

export const Route = createFileRoute('/_authed/$workspace/settings')({
  component: function SettingsRoute() {
    const { workspace, viewer } = Route.useRouteContext();
    return <SettingsPage workspace={workspace} viewer={viewer} />;
  },
});
