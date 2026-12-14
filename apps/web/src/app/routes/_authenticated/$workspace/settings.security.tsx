import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { SecuritySettings } from '@/pages/settings';

export const Route = createFileRoute('/_authenticated/$workspace/settings/security')({
  validateSearch: z.object({ error: z.string().optional() }),
  component: function SecuritySettingsRoute() {
    const { workspace } = Route.useRouteContext();
    return <SecuritySettings workspace={workspace} error={Route.useSearch().error} />;
  },
});
