import { createFileRoute } from '@tanstack/react-router';
import { useViewer } from '@/entities/session';
import { ProfileSettings } from '@/pages/settings';

export const Route = createFileRoute('/_authenticated/$workspace/settings/profile')({
  component: function ProfileSettingsRoute() {
    const { workspace } = Route.useRouteContext();
    return <ProfileSettings workspace={workspace} viewer={useViewer()} />;
  },
});
