import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { useViewer } from '@/entities/session';
import { DocumentPage } from '@/pages/document';

export const Route = createFileRoute('/_authenticated/$workspace/doc/$documentId')({
  validateSearch: z.object({ comments: z.literal('open').optional() }),
  component: function DocumentRoute() {
    const { workspace } = Route.useRouteContext();
    const viewer = useViewer();
    const { documentId } = Route.useParams();
    const { comments } = Route.useSearch();
    const navigate = Route.useNavigate();
    return (
      <DocumentPage
        key={documentId}
        workspace={workspace}
        viewer={viewer}
        documentId={documentId}
        commentsOpen={comments === 'open'}
        onCommentsChange={(open) =>
          void navigate({ search: open ? { comments: 'open' } : {}, replace: true })
        }
      />
    );
  },
});
