import { createFileRoute } from '@tanstack/react-router';
import { CyclePage } from '@/pages/cycle';

export const Route = createFileRoute('/_authenticated/$workspace/team/$teamKey_/cycle/$number')({
  component: function CycleRoute() {
    const { workspace } = Route.useRouteContext();
    const { teamKey, number } = Route.useParams();
    return (
      <CyclePage workspace={workspace} teamKey={teamKey.toUpperCase()} number={Number(number)} />
    );
  },
});
