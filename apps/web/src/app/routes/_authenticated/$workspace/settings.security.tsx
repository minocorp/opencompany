import { createFileRoute } from '@tanstack/react-router';
import { SecuritySettings } from '@/pages/settings';

export const Route = createFileRoute('/_authenticated/$workspace/settings/security')({
  component: function SecuritySettingsRoute() {
    const { workspace } = Route.useRouteContext();
    return <SecuritySettings workspace={workspace} />;
  },
});
