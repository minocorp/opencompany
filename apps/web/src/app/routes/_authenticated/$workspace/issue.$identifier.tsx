import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { useViewer } from '@/entities/session';
import { IssuePage } from '@/pages/issue';

export const Route = createFileRoute('/_authenticated/$workspace/issue/$identifier')({
  validateSearch: z.object({ thread: z.uuid().optional(), message: z.uuid().optional() }),
  component: function IssueRoute() {
    const { workspace } = Route.useRouteContext();
    const viewer = useViewer();
    const { identifier } = Route.useParams();
    const { thread, message } = Route.useSearch();
    return (
      <IssuePage
        workspace={workspace}
        viewer={viewer}
        identifier={identifier.toUpperCase()}
        threadId={thread}
        messageId={message}
      />
    );
  },
});
