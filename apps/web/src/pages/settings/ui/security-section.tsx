import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useLocation } from '@tanstack/react-router';
import { LaptopIcon, SmartphoneIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '@opencompany/ui/components/item';
import { authOptionsQuery, googleSignInHref, orpc, toastError, type Outputs } from '@/shared/api';
import {
  passwordHint,
  passwordMismatch,
  passwordPair,
  passwordsMatch,
  useAppForm,
} from '@/shared/form';
import { formatRelative } from '@/shared/lib';
import { GoogleMark, Loading, LoadError, Section } from '@/shared/ui';
import { z } from 'zod';
import { describeDevice } from '../lib/device.ts';
import { ConfirmButton } from './confirm-button.tsx';
import { RowActions, RowsState, SettingsSection } from './section.tsx';

type Methods = Outputs['account']['signInMethods'];

const ChangeSchema = z
  .object({ currentPassword: z.string().min(1, 'Enter your current password'), ...passwordPair })
  .refine(passwordsMatch, passwordMismatch);

const SetSchema = z
  .object({ currentPassword: z.string(), ...passwordPair })
  .refine(passwordsMatch, passwordMismatch);

export function SecuritySection() {
  const methods = useQuery(orpc.account.signInMethods.queryOptions());
  return (
    <>
      {methods.data ? (
        <>
          <SignInMethods methods={methods.data} />
          <PasswordForm hasPassword={methods.data.password} />
        </>
      ) : (
        <MethodsStatus query={methods} />
      )}
      <Devices />
    </>
  );
}

function MethodsStatus({ query }: { query: UseQueryResult }) {
  if (query.isLoadingError)
    return <LoadError className="py-6" onRetry={() => void query.refetch()} />;
  return <Loading className="h-32" />;
}

function SignInMethods({ methods }: { methods: Methods }) {
  const queryClient = useQueryClient();
  const pathname = useLocation({ select: (location) => location.pathname });
  const { data: options } = useQuery(authOptionsQuery());
  const disconnect = useMutation(
    orpc.account.disconnectGoogle.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: orpc.account.signInMethods.key() }),
      onError: toastError,
    }),
  );

  if (!options?.google && !methods.google) return null;
  return (
    <SettingsSection title="Sign-in methods" description="Other ways into your account.">
      <Item render={<li />}>
        <ItemMedia variant="icon">
          <GoogleMark />
        </ItemMedia>
        <ItemContent>
          <ItemTitle>Google</ItemTitle>
          <ItemDescription>
            {methods.google
              ? `Connected as ${methods.google.email}`
              : 'Sign in with your Google account.'}
          </ItemDescription>
        </ItemContent>
        {methods.google ? (
          <RowActions>
            <ConfirmButton
              label="Disconnect"
              title="Disconnect Google?"
              description="You will no longer be able to sign in with this Google account."
              confirm="Disconnect"
              onConfirm={() => disconnect.mutateAsync()}
            />
          </RowActions>
        ) : (
          <ItemActions>
            <Button
              size="sm"
              variant="outline"
              render={
                <a
                  href={googleSignInHref({ redirect: pathname, intent: 'link' })}
                  aria-label="Connect Google"
                />
              }
            >
              Connect
            </Button>
          </ItemActions>
        )}
      </Item>
    </SettingsSection>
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
        toastError(error);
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
      <form.AppForm>
        <form.Form className="grid gap-4">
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
          <form.SubmitButton className="w-fit">
            {hasPassword ? 'Change password' : 'Set password'}
          </form.SubmitButton>
        </form.Form>
      </form.AppForm>
    </Section>
  );
}

function Devices() {
  const queryClient = useQueryClient();
  const sessions = useQuery({
    ...orpc.account.sessions.queryOptions(),
    refetchOnMount: 'always',
  });
  const options = {
    onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.account.sessions.key() }),
    onError: toastError,
  };
  const signOut = useMutation(orpc.account.signOutSession.mutationOptions(options));
  const signOutOthers = useMutation(orpc.account.signOutOtherSessions.mutationOptions(options));
  const list = sessions.data ?? [];
  const others = list.filter(({ current }) => !current).length;

  return (
    <SettingsSection
      title="Devices"
      description="Where you’re signed in."
      action={
        others > 0 && (
          <Button
            size="sm"
            variant="outline"
            loading={signOutOthers.isPending}
            onClick={() => signOutOthers.mutate()}
          >
            Sign out other devices
          </Button>
        )
      }
    >
      <RowsState query={sessions} count={list.length} empty="No devices." />
      {list.map((session) => {
        const mobile = /iPhone|iPad|Android/.test(session.userAgent ?? '');
        const Icon = mobile ? SmartphoneIcon : LaptopIcon;
        return (
          <Item key={session.id} render={<li />}>
            <ItemMedia variant="icon">
              <Icon />
            </ItemMedia>
            <ItemContent>
              <ItemTitle>{describeDevice(session.userAgent)}</ItemTitle>
              <ItemDescription>
                {session.current ? 'This device' : `Active ${formatRelative(session.lastSeenAt)}`}
                {' · '}Signed in {formatRelative(session.createdAt)}
              </ItemDescription>
            </ItemContent>
            {!session.current && (
              <RowActions>
                <Button
                  size="sm"
                  variant="ghost"
                  loading={signOut.isPending && signOut.variables?.sessionId === session.id}
                  onClick={() => signOut.mutate({ sessionId: session.id })}
                >
                  Sign out
                </Button>
              </RowActions>
            )}
          </Item>
        );
      })}
    </SettingsSection>
  );
}
