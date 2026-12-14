import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { SignInPage } from '@/pages/auth';

export const Route = createFileRoute('/sign-in')({
  validateSearch: z.object({ redirect: z.string().optional() }),
  component: function SignInRoute() {
    return <SignInPage redirect={Route.useSearch().redirect} />;
  },
});
