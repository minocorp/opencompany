import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LaptopIcon, SmartphoneIcon } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@opencompany/ui/components/button';
import { errorMessage, orpc } from '@/shared/api';
import { useAppForm } from '@/shared/form';
import { formatRelative } from '@/shared/lib';
import { describeDevice } from '../lib/device.ts';
import { Section } from './section.tsx';

const Schema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: z.string().min(10, 'Use at least 10 characters').max(256),
    confirmPassword: z.string(),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    message: 'The passwords don’t match',
    path: ['confirmPassword'],
  });

export function SecuritySection() {
  return (
    <>
      <PasswordForm />
      <Devices />
    </>
  );
}

function PasswordForm() {
  const queryClient = useQueryClient();
  const change = useMutation(orpc.account.changePassword.mutationOptions());
  const form = useAppForm({
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
    validators: { onSubmit: Schema },
    onSubmit: async ({ value, formApi }) => {
      try {
        await change.mutateAsync({
          currentPassword: value.currentPassword,
          newPassword: value.newPassword,
        });
        formApi.reset();
        void queryClient.invalidateQueries({ queryKey: orpc.account.sessions.key() });
        toast.success('Password changed. Other devices were signed out.');
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
  });

  return (
    <Section title="Password" description="Changing it signs you out on every other device.">
      <form
        className="grid gap-4 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.AppField name="currentPassword">
          {(field) => (
            <field.TextField
              label="Current password"
              type="password"
              autoComplete="current-password"
            />
          )}
        </form.AppField>
        <form.AppField name="newPassword">
          {(field) => (
            <field.TextField label="New password" type="password" autoComplete="new-password" />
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
        <div>
          <form.AppForm>
            <form.SubmitButton>Change password</form.SubmitButton>
          </form.AppForm>
        </div>
      </form>
    </Section>
  );
}

function Devices() {
  const queryClient = useQueryClient();
  const { data: sessions = [] } = useQuery(orpc.account.sessions.queryOptions());
  const options = {
    onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.account.sessions.key() }),
    onError: (error: unknown) => toast.error(errorMessage(error)),
  };
  const signOut = useMutation(orpc.account.signOutSession.mutationOptions(options));
  const signOutOthers = useMutation(orpc.account.signOutOtherSessions.mutationOptions(options));
  const others = sessions.filter(({ current }) => !current).length;

  return (
    <Section
      title="Devices"
      description="Where you’re signed in."
      action={
        others > 0 && (
          <Button
            size="sm"
            variant="outline"
            disabled={signOutOthers.isPending}
            onClick={() => signOutOthers.mutate()}
          >
            Sign out other devices
          </Button>
        )
      }
    >
      {sessions.map((session) => {
        const mobile = /iPhone|iPad|Android/.test(session.userAgent ?? '');
        const Icon = mobile ? SmartphoneIcon : LaptopIcon;
        return (
          <div key={session.id} className="flex items-center gap-3 p-4">
            <Icon className="size-5 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{describeDevice(session.userAgent)}</p>
              <p className="text-xs text-muted-foreground">
                {session.current ? 'This device' : `Active ${formatRelative(session.lastSeenAt)}`}
                {' · '}Signed in {formatRelative(session.createdAt)}
              </p>
            </div>
            {!session.current && (
              <Button
                size="sm"
                variant="ghost"
                disabled={signOut.isPending}
                onClick={() => signOut.mutate({ sessionId: session.id })}
              >
                Sign out
              </Button>
            )}
          </div>
        );
      })}
    </Section>
  );
}
