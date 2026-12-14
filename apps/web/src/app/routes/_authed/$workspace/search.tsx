import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { SearchPage } from '@/pages/search';

export const Route = createFileRoute('/_authed/$workspace/search')({
  validateSearch: z.object({ q: z.string().optional() }),
  component: function SearchRoute() {
    const { workspace, viewer } = Route.useRouteContext();
    const { q = '' } = Route.useSearch();
    return <SearchPage workspace={workspace} viewer={viewer} query={q} />;
  },
});
