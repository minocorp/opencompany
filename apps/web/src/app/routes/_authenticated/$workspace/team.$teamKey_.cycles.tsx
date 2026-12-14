import { createFileRoute } from '@tanstack/react-router';
import { CyclesPage } from '@/pages/cycles';

export const Route = createFileRoute('/_authenticated/$workspace/team/$teamKey_/cycles')({
  component: function CyclesRoute() {
    const { workspace } = Route.useRouteContext();
    const { teamKey } = Route.useParams();
    return <CyclesPage workspace={workspace} teamKey={teamKey.toUpperCase()} />;
  },
});
