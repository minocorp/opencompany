import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { Button } from '@opencompany/ui/components/button';
import { viewerQuery } from '@/entities/session';
import { workspacesQuery } from '@/entities/workspace';
import {
  authOptionsQuery,
  errorCode,
  isNotFound,
  orpc,
  toastError,
  type Outputs,
} from '@/shared/api';
import { formatDate, useDocumentTitle } from '@/shared/lib';
import { AuthLayout, GoogleButton, LoadingScreen } from '@/shared/ui';

type Invitation = Outputs['invitations']['preview'];

export function InvitePage({ token }: { token: string }) {
  const viewer = useQuery(viewerQuery());
  const preview = useQuery(orpc.invitations.preview.queryOptions({ input: { token } }));
  useDocumentTitle(preview.data ? `Join ${preview.data.workspace.name}` : 'Invitation');

  if (preview.isPending || viewer.isPending) return <LoadingScreen />;
  if (preview.isError)
    return (
      <InviteUnavailable invalid={isNotFound(preview.error)} retry={() => void preview.refetch()} />
    );
  return <InviteOffer token={token} invitation={preview.data} viewerName={viewer.data?.name} />;
}

/** Only a link the server doesn't know is dead; any other failure can be retried. */
function InviteUnavailable({ invalid, retry }: { invalid: boolean; retry: () => void }) {
  if (!invalid)
    return (
      <AuthLayout
        title="Couldn’t load the invitation"
        description="Something went wrong. Check your connection, then try again."
      >
        <Button variant="outline" className="w-full" onClick={retry}>
          Try again
        </Button>
      </AuthLayout>
    );
  return (
    <AuthLayout
      title="Invitation unavailable"
      description="This link is invalid, expired or already used. Ask whoever invited you for a new one."
    >
      <Button variant="outline" className="w-full" render={<Link to="/" />}>
        Go to opencompany
      </Button>
    </AuthLayout>
  );
}

/** What the invitation offers: joining when signed in, signing in or up when not. */
function InviteOffer({
  token,
  invitation,
  viewerName,
}: {
  token: string;
  invitation: Invitation;
  viewerName: string | undefined;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const accept = useMutation(orpc.invitations.accept.mutationOptions());
  const { data: options } = useQuery(authOptionsQuery());
  const redirect = `/invite/${token}`;

  async function join() {
    try {
      await accept.mutateAsync({ token });
    } catch (error) {
      if (errorCode(error) !== 'CONFLICT') {
        toastError(error);
        return;
      }
    }
    await queryClient.invalidateQueries({ queryKey: workspacesQuery().queryKey });
    await navigate({ to: '/$workspace', params: { workspace: invitation.workspace.slug } });
  }

  return (
    <AuthLayout
      title={`Join ${invitation.workspace.name}`}
      description={`You are invited as ${invitation.role === 'admin' ? 'an admin' : 'a member'}. The invitation expires on ${formatDate(invitation.expiresAt)}.`}
    >
      <div className="grid gap-2">
        {viewerName !== undefined ? (
          <Button
            className="h-auto min-h-8 py-1.5 whitespace-normal"
            loading={accept.isPending}
            onClick={() => void join()}
          >
            Join as {viewerName}
          </Button>
        ) : (
          <>
            {options?.google && <GoogleButton redirect={redirect} />}
            <Button render={<Link to="/sign-up" search={{ redirect }} />}>
              Create an account to join
            </Button>
            <Button variant="ghost" render={<Link to="/sign-in" search={{ redirect }} />}>
              I already have an account
            </Button>
          </>
        )}
      </div>
    </AuthLayout>
  );
}
