import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { useViewer } from '@/entities/session';
import { SearchPage } from '@/pages/search';

export const Route = createFileRoute('/_authenticated/$workspace/search')({
  validateSearch: z.object({ q: z.string().optional() }),
  component: function SearchRoute() {
    const { workspace } = Route.useRouteContext();
    const viewer = useViewer();
    const { q = '' } = Route.useSearch();
    return <SearchPage workspace={workspace} viewer={viewer} query={q} />;
  },
});
