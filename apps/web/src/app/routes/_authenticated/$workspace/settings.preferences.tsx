import { createFileRoute } from '@tanstack/react-router';
import { PreferenceSettings } from '@/pages/settings';

export const Route = createFileRoute('/_authenticated/$workspace/settings/preferences')({
  component: function PreferenceSettingsRoute() {
    const { workspace } = Route.useRouteContext();
    return <PreferenceSettings workspace={workspace} />;
  },
});
