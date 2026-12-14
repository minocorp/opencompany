import { createFileRoute, redirect } from '@tanstack/react-router';
import { channelsQuery } from '@/entities/channel';
import { WorkspaceHomePage } from '@/pages/workspace-home';

export const Route = createFileRoute('/_authenticated/$workspace/')({
  beforeLoad: async ({ context: { queryClient, workspace } }) => {
    const channels = await queryClient.fetchQuery(channelsQuery(workspace.id));
    const first = channels.find(
      (channel) => channel.joined && channel.kind !== 'direct' && !channel.archivedAt,
    );
    if (first) {
      throw redirect({
        to: '/$workspace/c/$channelId',
        params: { workspace: workspace.slug, channelId: first.id },
      });
    }
  },
  component: function WorkspaceHomeRoute() {
    return <WorkspaceHomePage workspace={Route.useRouteContext().workspace} />;
  },
});
