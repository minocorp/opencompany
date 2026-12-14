import { createFileRoute } from '@tanstack/react-router';
import { GeneralSettings } from '@/pages/settings';

export const Route = createFileRoute('/_authed/$workspace/settings/general')({
  component: function GeneralSettingsRoute() {
    const { workspace } = Route.useRouteContext();
    return <GeneralSettings workspace={workspace} />;
  },
});
