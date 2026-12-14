import { createFileRoute } from '@tanstack/react-router';
import { CallLinkPage } from '@/pages/call-link';

export const Route = createFileRoute('/call/$code')({
  component: function CallLinkRoute() {
    return <CallLinkPage code={Route.useParams().code} />;
  },
});
