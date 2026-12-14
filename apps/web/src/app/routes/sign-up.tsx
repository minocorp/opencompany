import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { SignUpPage } from '@/pages/auth';

export const Route = createFileRoute('/sign-up')({
  validateSearch: z.object({ redirect: z.string().optional() }),
  component: function SignUpRoute() {
    return <SignUpPage redirect={Route.useSearch().redirect} />;
  },
});
