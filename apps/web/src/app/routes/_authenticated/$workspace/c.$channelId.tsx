import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { useViewer } from '@/entities/session';
import { ChannelPage } from '@/pages/channel';

export const Route = createFileRoute('/_authenticated/$workspace/c/$channelId')({
  validateSearch: z.object({
    thread: z.uuid().optional(),
    message: z.uuid().optional(),
    tab: z.literal('home').optional(),
  }),
  component: function ChannelRoute() {
    const { workspace } = Route.useRouteContext();
    const viewer = useViewer();
    const { channelId } = Route.useParams();
    const { thread, message, tab } = Route.useSearch();
    return (
      <ChannelPage
        workspace={workspace}
        viewer={viewer}
        channelId={channelId}
        threadId={thread}
        messageId={message}
        tab={tab}
      />
    );
  },
});
