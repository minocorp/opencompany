import { useQueryClient } from '@tanstack/react-query';
import {
  createFileRoute,
  notFound,
  Outlet,
  useLocation,
  useNavigate,
} from '@tanstack/react-router';
import { useEffect } from 'react';
import { SidebarInset, SidebarProvider } from '@opencompany/ui/components/sidebar';
import { useTimeZoneSync, useViewer } from '@/entities/session';
import { lastWorkspace, useWorkspaceSync, workspacesQuery } from '@/entities/workspace';
import { MessageBody } from '@/entities/message';
import { BotFormHost, BotToolsMenu } from '@/features/bot-ui';
import { CallHost, CallProvider } from '@/features/call';
import { CreateIssueHost } from '@/features/create-issue';
import { ShortcutsHost } from '@/features/keyboard-shortcuts';
import { RichTextField, useMessageRenderers } from '@/features/rich-text';
import { CommandMenu } from '@/widgets/command-menu';
import {
  isSettingsPath,
  SettingsSidebar,
  useRememberAppLocation,
} from '@/widgets/settings-sidebar';
import { WorkspaceSidebar } from '@/widgets/workspace-sidebar';
import { useWorkspaceEvents } from '../../../realtime/index.ts';

export const Route = createFileRoute('/_authenticated/$workspace')({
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
  const settings = isSettingsPath(useLocation({ select: ({ pathname }) => pathname }));
  useRememberAppLocation();
  const renderers = useMessageRenderers(workspace, viewer.id);

  useEffect(() => lastWorkspace.set(workspace.slug), [workspace.slug]);
  useTimeZoneSync(viewer);
  useWorkspaceSync(workspace);

  useWorkspaceEvents(workspace.id, viewer.id, () => {
    void queryClient.invalidateQueries({ queryKey: workspacesQuery().queryKey });
    void navigate({ to: '/' });
  });

  return (
    <CallProvider>
      <SidebarProvider className="h-svh">
        {settings ? (
          <SettingsSidebar workspace={workspace} viewer={viewer} />
        ) : (
          <WorkspaceSidebar workspace={workspace} viewer={viewer} />
        )}
        <SidebarInset className="min-h-0 overflow-hidden">
          <Outlet />
        </SidebarInset>
        <CommandMenu workspace={workspace} viewer={viewer} />
        <ShortcutsHost />
        <CreateIssueHost
          workspace={workspace}
          renderDescription={(field) => (
            <RichTextField
              {...field}
              workspace={workspace}
              viewerId={viewer.id}
              label="Description"
              placeholder="Add a description…"
              className="min-h-24"
            />
          )}
        />
        <BotFormHost
          workspaceId={workspace.id}
          markdown={(text) => <MessageBody body={text} {...renderers} />}
        />
        <CallHost
          workspace={workspace}
          viewer={viewer}
          tools={(call) => <BotToolsMenu workspaceId={call.workspaceId} callId={call.id} />}
        />
      </SidebarProvider>
    </CallProvider>
  );
}
