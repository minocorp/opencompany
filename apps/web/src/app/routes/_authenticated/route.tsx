import { Outlet, createFileRoute, redirect } from '@tanstack/react-router';
import { viewerQuery } from '@/entities/session';
import { useDesktopNotifications } from '@/features/push-notifications';
import { errorCode } from '@/shared/api';

export const Route = createFileRoute('/_authenticated')({
  beforeLoad: async ({ context, location }) => {
    try {
      return { viewer: await context.queryClient.fetchQuery(viewerQuery()) };
    } catch (error) {
      if (errorCode(error) !== 'UNAUTHORIZED') throw error;
      throw redirect({ to: '/sign-in', search: { redirect: location.href } });
    }
  },
  component: Authenticated,
});

function Authenticated() {
  useDesktopNotifications();
  return <Outlet />;
}
