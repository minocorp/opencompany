import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { TeamPage } from '@/pages/team';

export const Route = createFileRoute('/_authenticated/$workspace/team/$teamKey')({
  validateSearch: z.object({
    view: z.enum(['board', 'list']).optional(),
    assignee: z.uuid().optional(),
    label: z.uuid().optional(),
    priority: z.coerce.number().int().min(0).max(4).optional(),
  }),
  component: function TeamRoute() {
    const { workspace } = Route.useRouteContext();
    const { teamKey } = Route.useParams();
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    return (
      <TeamPage
        workspace={workspace}
        teamKey={teamKey.toUpperCase()}
        search={search}
        onSearchChange={(changes) =>
          void navigate({ search: (previous) => ({ ...previous, ...changes }), replace: true })
        }
      />
    );
  },
});
