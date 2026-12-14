import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import { auth, AuthError } from '@/shared/api';
import { useAppForm } from '@/shared/form';
import { useDocumentTitle } from '@/shared/lib';
import { AuthLayout } from './auth-layout.tsx';

const Schema = z
  .object({
    password: z.string().min(10, 'Use at least 10 characters').max(256),
    confirmPassword: z.string(),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: 'The passwords don’t match',
    path: ['confirmPassword'],
  });

export function ResetPasswordPage({ token }: { token: string }) {
  useDocumentTitle('Choose a new password');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const form = useAppForm({
    defaultValues: { password: '', confirmPassword: '' },
    validators: { onSubmit: Schema },
    onSubmit: async ({ value }) => {
      try {
        await auth.resetPassword({ token, password: value.password });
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
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.AppField name="password">
          {(field) => (
            <field.TextField
              label="New password"
              type="password"
              autoComplete="new-password"
              description="At least 10 characters."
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
        <form.AppForm>
          <form.SubmitButton className="w-full">Change password</form.SubmitButton>
        </form.AppForm>
      </form>
    </AuthLayout>
  );
}
