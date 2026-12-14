import { createFileRoute, Outlet } from '@tanstack/react-router';
import { useViewer } from '@/entities/session';
import { SettingsLayout } from '@/pages/settings';

export const Route = createFileRoute('/_authenticated/$workspace/settings')({
  component: function SettingsRoute() {
    const { workspace } = Route.useRouteContext();
    const viewer = useViewer();
    return (
      <SettingsLayout workspace={workspace} viewer={viewer}>
        <Outlet />
      </SettingsLayout>
    );
  },
});
