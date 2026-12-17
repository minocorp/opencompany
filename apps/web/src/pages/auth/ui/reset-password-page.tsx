import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { auth, AuthError } from '@/shared/api';
import {
  passwordHint,
  passwordMismatch,
  passwordPair,
  passwordsMatch,
  useAppForm,
} from '@/shared/form';
import { z } from 'zod';
import { useDocumentTitle } from '@/shared/lib';
import { AuthLayout } from '@/shared/ui';

const Schema = z.object(passwordPair).refine(passwordsMatch, passwordMismatch);

export function ResetPasswordPage({ token }: { token: string }) {
  useDocumentTitle('Choose a new password');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const form = useAppForm({
    defaultValues: { newPassword: '', confirmPassword: '' },
    validators: { onSubmit: Schema },
    onSubmit: async ({ value }) => {
      try {
        await auth.resetPassword({ token, password: value.newPassword });
        queryClient.clear();
        toast.success('Password changed. You’re signed in.');
        await navigate({ to: '/' });
      } catch (error) {
        toast.error(
          error instanceof AuthError && error.code === 'invalid_token'
            ? 'This link has expired or was already used. Ask for a new one.'
            : 'Could not change the password',
        );
      }
    },
  });

  return (
    <AuthLayout
      title="Choose a new password"
      description="You’ll be signed out everywhere else."
      footer={
        <Link to="/forgot-password" className="text-foreground underline">
          Send a new link
        </Link>
      }
    >
      <form.AppForm>
        <form.Form className="grid gap-4">
          <form.AppField name="newPassword">
            {(field) => (
              <field.TextField
                label="New password"
                type="password"
                autoComplete="new-password"
                description={passwordHint}
              />
            )}
          </form.AppField>
          <form.AppField name="confirmPassword">
            {(field) => (
              <field.TextField
                label="Confirm new password"
                type="password"
                autoComplete="new-password"
              />
            )}
          </form.AppField>
          <form.SubmitButton className="w-full">Change password</form.SubmitButton>
        </form.Form>
      </form.AppForm>
    </AuthLayout>
  );
}
