import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { auth, AuthError, authOptionsQuery } from '@/shared/api';
import { useAppForm } from '@/shared/form';
import { safeRedirect } from '@/shared/lib';
import { AuthLayout } from './auth-layout.tsx';

const Schema = z.object({
  email: z.email('Enter a valid email'),
  password: z.string().min(1, 'Enter your password'),
});

export function SignInPage({ redirect }: { redirect: string | undefined }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: options } = useQuery(authOptionsQuery());
  const form = useAppForm({
    defaultValues: { email: '', password: '' },
    validators: { onSubmit: Schema },
    onSubmit: async ({ value }) => {
      try {
        await auth.signIn(value);
        queryClient.clear();
        await navigate({ href: safeRedirect(redirect) });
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
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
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
        <form.AppForm>
          <form.SubmitButton className="w-full">Sign in</form.SubmitButton>
        </form.AppForm>
      </form>
    </AuthLayout>
  );
}
