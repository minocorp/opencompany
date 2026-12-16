import { Link } from '@tanstack/react-router';
import { MailCheckIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { auth } from '@/shared/api';
import { Email, useAppForm } from '@/shared/form';
import { useDocumentTitle } from '@/shared/lib';
import { AuthLayout } from '@/shared/ui';

const Schema = z.object({ email: Email });

export function ForgotPasswordPage() {
  useDocumentTitle('Reset your password');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const form = useAppForm({
    defaultValues: { email: '' },
    validators: { onSubmit: Schema },
    onSubmit: async ({ value }) => {
      try {
        await auth.requestPasswordReset(value);
        setSentTo(value.email);
      } catch {
        toast.error('Could not send the email. Try again in a minute.');
      }
    },
  });
  const footer = (
    <Link to="/sign-in" className="text-foreground underline">
      Back to sign in
    </Link>
  );

  if (sentTo)
    return (
      <AuthLayout
        title="Check your email"
        description={`If ${sentTo} has an account, a link to choose a new password is on its way. It works for one hour.`}
        footer={footer}
      >
        <MailCheckIcon className="mx-auto size-10 text-muted-foreground" />
      </AuthLayout>
    );

  return (
    <AuthLayout
      title="Reset your password"
      description="Enter the email you sign in with and we’ll send you a link."
      footer={footer}
    >
      <form.AppForm>
        <form.Form className="grid gap-4">
          <form.AppField name="email">
            {(field) => <field.TextField label="Email" type="email" autoComplete="email" />}
          </form.AppField>
          <form.SubmitButton className="w-full">Send reset link</form.SubmitButton>
        </form.Form>
      </form.AppForm>
    </AuthLayout>
  );
}
