import { createFileRoute } from '@tanstack/react-router';
import { ApiKeySettings } from '@/pages/settings';

export const Route = createFileRoute('/_authenticated/$workspace/settings/api-keys')({
  component: function ApiKeySettingsRoute() {
    const { workspace } = Route.useRouteContext();
    return <ApiKeySettings workspace={workspace} />;
  },
});
