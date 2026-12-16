import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import { Checkbox } from '@opencompany/ui/components/checkbox';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
} from '@opencompany/ui/components/field';
import { useViewer } from '@/entities/session';
import { AuthError, authorization } from '@/shared/api';
import { useDocumentTitle } from '@/shared/lib';
import { AuthLayout, LoadingScreen } from '@/shared/ui';

const failures: Record<string, string> = {
  invalid_client: 'This app isn’t registered, or its details couldn’t be loaded.',
  invalid_redirect_uri: 'This app asked to send you somewhere it didn’t register.',
  invalid_request: 'The link that brought you here is incomplete.',
};

/** Where an app such as Claude or ChatGPT asks to act as you through MCP. */
export function AuthorizePage({ params }: { params: Record<string, string> }) {
  const viewer = useViewer();
  const [readOnly, setReadOnly] = useState(false);
  const check = useQuery({
    queryKey: ['authorize', params],
    queryFn: () => authorization.check(params),
    retry: false,
    staleTime: Infinity,
  });
  const decide = useMutation({
    mutationFn: authorization.decide,
    onSuccess: ({ redirect }) => window.location.assign(redirect),
    onError: () => toast.error('Could not finish connecting. Try again.'),
  });
  const redirect = check.data && 'redirect' in check.data ? check.data.redirect : null;
  useDocumentTitle(
    check.data && 'client' in check.data ? `Connect ${check.data.client.name}` : 'Connect an app',
  );

  useEffect(() => {
    if (redirect) window.location.assign(redirect);
  }, [redirect]);

  if (check.error)
    return (
      <AuthLayout
        title="Can’t connect this app"
        description={
          (check.error instanceof AuthError && failures[check.error.code]) ||
          'Something went wrong. Start again from the app.'
        }
        footer={<span>Signed in as {viewer.email ?? viewer.name}</span>}
      >
        {null}
      </AuthLayout>
    );
  if (!check.data || 'redirect' in check.data) return <LoadingScreen />;

  const { client, write } = check.data;
  const answer = (allow: boolean) => decide.mutate({ params, allow, write: write && !readOnly });
  return (
    <AuthLayout
      title={`Connect ${client.name}`}
      description={`${client.name} will act as you in every workspace you belong to.`}
      footer={<span>Signed in as {viewer.email ?? viewer.name}</span>}
    >
      <div className="grid gap-6">
        <p className="text-sm text-muted-foreground">
          {client.verified ? (
            <>
              From <span className="font-medium text-foreground">{client.host}</span>
            </>
          ) : (
            <>
              Unverified app returning to{' '}
              <span className="font-medium text-foreground">{client.host}</span>. Only continue if
              you started this.
            </>
          )}
        </p>
        <Field orientation="horizontal">
          <Checkbox
            id="authorize-read-only"
            checked={!write || readOnly}
            disabled={!write}
            onCheckedChange={(checked) => setReadOnly(checked)}
          />
          <FieldContent>
            <FieldLabel htmlFor="authorize-read-only">Read only</FieldLabel>
            <FieldDescription>
              {write
                ? 'Let it look things up but not post, edit or delete.'
                : 'It asked only to look things up.'}
            </FieldDescription>
          </FieldContent>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Button variant="outline" disabled={decide.isPending} onClick={() => answer(false)}>
            Cancel
          </Button>
          <Button disabled={decide.isPending} onClick={() => answer(true)}>
            Allow
          </Button>
        </div>
      </div>
    </AuthLayout>
  );
}
