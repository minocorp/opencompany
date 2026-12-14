import { createFileRoute } from '@tanstack/react-router';
import { BotSettings } from '@/pages/settings';

export const Route = createFileRoute('/_authed/$workspace/settings/bots')({
  component: function BotSettingsRoute() {
    const { workspace } = Route.useRouteContext();
    return <BotSettings workspace={workspace} />;
  },
});
