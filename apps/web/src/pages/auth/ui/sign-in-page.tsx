import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { auth, AuthError, authOptionsQuery } from '@/shared/api';
import { Email, useAppForm } from '@/shared/form';
import { safeRedirect, useDocumentTitle } from '@/shared/lib';
import { AuthLayout, GoogleOption } from '@/shared/ui';

const Schema = z.object({
  email: Email,
  password: z.string().min(1, 'Enter your password'),
});

const googleFailures: Record<string, string> = {
  google_failed: 'Signing in with Google didn’t finish. Try again.',
  google_unverified: 'Google hasn’t verified the email of that account.',
  account_exists:
    'This email already has an account. Sign in with your password, then connect Google in Settings → Security.',
  invitation_required: 'You need an invitation link to join this server.',
};

export function SignInPage({
  redirect,
  error,
}: {
  redirect: string | undefined;
  error: string | undefined;
}) {
  useDocumentTitle('Sign in');
  const navigate = useNavigate();
  useEffect(() => {
    if (!error) return;
    toast.error(googleFailures[error] ?? 'Could not sign in');
    void navigate({
      to: '.',
      search: (previous) => ({ ...previous, error: undefined }),
      replace: true,
    });
  }, [error, navigate]);
  const { data: options } = useQuery(authOptionsQuery());
  const form = useAppForm({
    defaultValues: { email: '', password: '' },
    validators: { onSubmit: Schema },
    onSubmit: async ({ value }) => {
      try {
        await auth.signIn(value);
        location.assign(safeRedirect(redirect));
      } catch (error) {
        toast.error(
          error instanceof AuthError && error.code === 'invalid_credentials'
            ? 'Wrong email or password'
            : 'Could not sign in',
        );
      }
    },
  });

  return (
    <AuthLayout
      title="Sign in"
      description="Welcome back to opencompany."
      footer={
        options?.signUp === 'invite' && !redirect?.startsWith('/invite/') ? (
          <span>New here? Ask a teammate for an invitation link.</span>
        ) : (
          <span>
            New here?{' '}
            <Link to="/sign-up" search={{ redirect }} className="text-foreground underline">
              Create an account
            </Link>
          </span>
        )
      }
    >
      <GoogleOption redirect={redirect} />
      <form.AppForm>
        <form.Form className="grid gap-4">
          <form.AppField name="email">
            {(field) => <field.TextField label="Email" type="email" autoComplete="email" />}
          </form.AppField>
          <form.AppField name="password">
            {(field) => (
              <field.TextField label="Password" type="password" autoComplete="current-password" />
            )}
          </form.AppField>
          {options?.passwordReset && (
            <Link
              to="/forgot-password"
              className="-mt-2 justify-self-end text-sm text-muted-foreground hover:text-foreground"
            >
              Forgot your password?
            </Link>
          )}
          <form.SubmitButton className="w-full">Sign in</form.SubmitButton>
        </form.Form>
      </form.AppForm>
    </AuthLayout>
  );
}
