import { createFileRoute } from '@tanstack/react-router';
import { useViewer } from '@/entities/session';
import { MemberSettings } from '@/pages/settings';

export const Route = createFileRoute('/_authenticated/$workspace/settings/members')({
  component: function MemberSettingsRoute() {
    const { workspace } = Route.useRouteContext();
    const viewer = useViewer();
    return <MemberSettings workspace={workspace} viewer={viewer} />;
  },
});
