import { createFileRoute } from '@tanstack/react-router';
import { AuthorizePage } from '@/pages/auth';

/**
 * OAuth authorization endpoint for apps connecting to /mcp. The query string is read as sent:
 * the router's search parsing would turn values such as `state=123` into numbers.
 */
export const Route = createFileRoute('/_authenticated/authorize')({
  component: function AuthorizeRoute() {
    const params = Object.fromEntries(new URLSearchParams(window.location.search));
    return <AuthorizePage params={params} />;
  },
});
