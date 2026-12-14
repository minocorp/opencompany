import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { LaptopIcon, SmartphoneIcon } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button, buttonVariants } from '@opencompany/ui/components/button';
import { authOptionsQuery, errorMessage, googleSignInHref, orpc } from '@/shared/api';
import { useAppForm } from '@/shared/form';
import { formatRelative } from '@/shared/lib';
import { GoogleMark } from '@/shared/ui';
import { describeDevice } from '../lib/device.ts';
import { Section } from './section.tsx';

const ChangeSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: z.string().min(10, 'Use at least 10 characters').max(256),
    confirmPassword: z.string(),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    message: 'The passwords don’t match',
    path: ['confirmPassword'],
  });

const SetSchema = z
  .object({
    currentPassword: z.string(),
    newPassword: z.string().min(10, 'Use at least 10 characters').max(256),
    confirmPassword: z.string(),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    message: 'The passwords don’t match',
    path: ['confirmPassword'],
  });

const linkFailures: Record<string, string> = {
  google_failed: 'Connecting Google didn’t finish. Try again.',
  google_unverified: 'Google hasn’t verified the email of that account.',
  google_in_use: 'That Google account already belongs to another opencompany account.',
  google_already_connected: 'Another Google account is connected. Disconnect it first.',
};

export function SecuritySection({ error }: { error: string | undefined }) {
  const { data: methods } = useQuery(orpc.account.signInMethods.queryOptions());
  return (
    <>
      <SignInMethods error={error} />
      {methods && <PasswordForm key={String(methods.password)} hasPassword={methods.password} />}
      <Devices />
    </>
  );
}

function SignInMethods({ error }: { error: string | undefined }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const pathname = useLocation({ select: (location) => location.pathname });
  const { data: options } = useQuery(authOptionsQuery());
  const { data: methods } = useQuery(orpc.account.signInMethods.queryOptions());
  const disconnect = useMutation(
    orpc.account.disconnectGoogle.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: orpc.account.signInMethods.key() }),
      onError: (failure) => toast.error(errorMessage(failure)),
    }),
  );

  useEffect(() => {
    if (!error) return;
    toast.error(linkFailures[error] ?? 'Could not connect Google');
    void navigate({ to: '.', search: {}, replace: true });
  }, [error, navigate]);

  if (!methods || (!options?.google && !methods.google)) return null;
  return (
    <Section title="Sign-in methods" description="Other ways into your account.">
      <div className="flex items-center gap-3 p-4">
        <GoogleMark className="size-5 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Google</p>
          <p className="truncate text-xs text-muted-foreground">
            {methods.google
              ? `Connected as ${methods.google.email}`
              : 'Sign in with your Google account.'}
          </p>
        </div>
        {methods.google ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={disconnect.isPending}
            onClick={() => disconnect.mutate()}
          >
            Disconnect
          </Button>
        ) : (
          <a
            href={googleSignInHref({ redirect: pathname, intent: 'link' })}
            className={buttonVariants({ size: 'sm', variant: 'outline' })}
          >
            Connect
          </a>
        )}
      </div>
    </Section>
  );
}

function PasswordForm({ hasPassword }: { hasPassword: boolean }) {
  const queryClient = useQueryClient();
  const change = useMutation(orpc.account.changePassword.mutationOptions());
  const form = useAppForm({
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
    validators: { onSubmit: hasPassword ? ChangeSchema : SetSchema },
    onSubmit: async ({ value, formApi }) => {
      try {
        await change.mutateAsync({
          ...(hasPassword && { currentPassword: value.currentPassword }),
          newPassword: value.newPassword,
        });
        formApi.reset();
        void queryClient.invalidateQueries({ queryKey: orpc.account.sessions.key() });
        void queryClient.invalidateQueries({ queryKey: orpc.account.signInMethods.key() });
        toast.success(
          hasPassword
            ? 'Password changed. Other devices were signed out.'
            : 'Password set. Other devices were signed out.',
        );
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
  });

  return (
    <Section
      title="Password"
      description={
        hasPassword
          ? 'Changing it signs you out on every other device.'
          : 'Set one to sign in with your email as well as Google.'
      }
    >
      <form
        className="grid gap-4 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        {hasPassword && (
          <form.AppField name="currentPassword">
            {(field) => (
              <field.TextField
                label="Current password"
                type="password"
                autoComplete="current-password"
              />
            )}
          </form.AppField>
        )}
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
            <form.SubmitButton>
              {hasPassword ? 'Change password' : 'Set password'}
            </form.SubmitButton>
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
