import { createFileRoute } from '@tanstack/react-router';
import { InvitePage } from '@/pages/invite';

export const Route = createFileRoute('/invite/$token')({
  component: function InviteRoute() {
    return <InvitePage token={Route.useParams().token} />;
  },
});
