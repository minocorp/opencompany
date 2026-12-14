import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { auth, AuthError } from '@/shared/api';
import { useAppForm } from '@/shared/form';
import { safeRedirect } from '@/shared/lib';
import { AuthLayout } from './auth-layout.tsx';
import { GoogleOption } from './google-option.tsx';

const Schema = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(100),
  email: z.email('Enter a valid email'),
  password: z.string().min(10, 'Use at least 10 characters').max(256),
});

function invitationOf(redirect: string | undefined) {
  return /^\/invite\/([^/?#]+)/.exec(redirect ?? '')?.[1];
}

const failures: Record<string, string> = {
  email_taken: 'That email already has an account',
  invitation_required: 'You need an invitation link to join this server',
};

export function SignUpPage({ redirect }: { redirect: string | undefined }) {
  const invitation = invitationOf(redirect);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const form = useAppForm({
    defaultValues: { name: '', email: '', password: '' },
    validators: { onSubmit: Schema },
    onSubmit: async ({ value }) => {
      try {
        await auth.signUp({ ...value, ...(invitation && { invitation }) });
        queryClient.clear();
        await navigate({ href: safeRedirect(redirect) });
      } catch (error) {
        toast.error(
          (error instanceof AuthError && failures[error.code]) || 'Could not create the account',
        );
      }
    },
  });

  return (
    <AuthLayout
      title="Create an account"
      description="One account for every workspace you join."
      footer={
        <span>
          Already have an account?{' '}
          <Link to="/sign-in" search={{ redirect }} className="text-foreground underline">
            Sign in
          </Link>
        </span>
      }
    >
      <GoogleOption redirect={redirect} />
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.AppField name="name">
          {(field) => <field.TextField label="Name" autoComplete="name" />}
        </form.AppField>
        <form.AppField name="email">
          {(field) => <field.TextField label="Email" type="email" autoComplete="email" />}
        </form.AppField>
        <form.AppField name="password">
          {(field) => (
            <field.TextField
              label="Password"
              type="password"
              autoComplete="new-password"
              description="At least 10 characters."
            />
          )}
        </form.AppField>
        <form.AppForm>
          <form.SubmitButton className="w-full">Create account</form.SubmitButton>
        </form.AppForm>
      </form>
    </AuthLayout>
  );
}
