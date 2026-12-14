import { createFileRoute, redirect } from '@tanstack/react-router';
import { lastWorkspace, workspacesQuery } from '@/entities/workspace';

export const Route = createFileRoute('/_authenticated/')({
  beforeLoad: async ({ context }) => {
    const workspaces = await context.queryClient.fetchQuery(workspacesQuery());
    const preferred = lastWorkspace.get();
    const target = workspaces.find(({ slug }) => slug === preferred) ?? workspaces[0];
    if (!target) throw redirect({ to: '/new' });
    throw redirect({ to: '/$workspace', params: { workspace: target.slug } });
  },
});
