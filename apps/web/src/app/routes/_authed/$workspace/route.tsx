import { useQueryClient } from '@tanstack/react-query';
import { createFileRoute, notFound, Outlet, useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';
import { SidebarInset, SidebarProvider } from '@opencompany/ui/components/sidebar';
import { useViewer } from '@/entities/session';
import { lastWorkspace, workspacesQuery } from '@/entities/workspace';
import { CreateIssueHost } from '@/features/create-issue';
import { WorkspaceSidebar } from '@/widgets/workspace-sidebar';
import { useWorkspaceEvents } from '../../../realtime/index.ts';

export const Route = createFileRoute('/_authed/$workspace')({
  beforeLoad: async ({ context, params }) => {
    const workspaces = await context.queryClient.fetchQuery(workspacesQuery());
    const workspace = workspaces.find(({ slug }) => slug === params.workspace);
    if (!workspace) throw notFound();
    return { workspace };
  },
  component: WorkspaceLayout,
  notFoundComponent: () => (
    <main className="flex min-h-svh items-center justify-center text-sm text-muted-foreground">
      Workspace not found.
    </main>
  ),
});

function WorkspaceLayout() {
  const { workspace } = Route.useRouteContext();
  const viewer = useViewer();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  useEffect(() => lastWorkspace.set(workspace.slug), [workspace.slug]);

  useWorkspaceEvents(workspace.id, viewer.id, () => {
    void queryClient.invalidateQueries({ queryKey: workspacesQuery().queryKey });
    void navigate({ to: '/' });
  });

  return (
    <SidebarProvider className="h-svh">
      <WorkspaceSidebar workspace={workspace} viewer={viewer} />
      <SidebarInset className="min-h-0 overflow-hidden">
        <Outlet />
      </SidebarInset>
      <CreateIssueHost workspace={workspace} />
    </SidebarProvider>
  );
}
