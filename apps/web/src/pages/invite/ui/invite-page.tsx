import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { Button } from '@opencompany/ui/components/button';
import {
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@opencompany/ui/components/card';
import { Spinner } from '@opencompany/ui/components/spinner';
import { viewerQuery } from '@/entities/session';
import { workspacesQuery } from '@/entities/workspace';
import { authOptionsQuery, errorCode, orpc, toastError } from '@/shared/api';
import { formatDate, useDocumentTitle } from '@/shared/lib';
import { AuthCard, GoogleButton } from '@/shared/ui';

export function InvitePage({ token }: { token: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const viewer = useQuery(viewerQuery());
  const preview = useQuery(orpc.invitations.preview.queryOptions({ input: { token } }));
  const accept = useMutation(orpc.invitations.accept.mutationOptions());
  const { data: options } = useQuery(authOptionsQuery());
  const redirect = `/invite/${token}`;
  useDocumentTitle(preview.data ? `Join ${preview.data.workspace.name}` : 'Invitation');

  async function join(slug: string) {
    try {
      await accept.mutateAsync({ token });
    } catch (error) {
      if (errorCode(error) !== 'CONFLICT') {
        toastError(error);
        return;
      }
    }
    await queryClient.invalidateQueries({ queryKey: workspacesQuery().queryKey });
    await navigate({ to: '/$workspace', params: { workspace: slug } });
  }

  return (
    <AuthCard>
      {preview.isPending ? (
        <CardContent className="flex justify-center py-10">
          <Spinner />
        </CardContent>
      ) : preview.isError ? (
        <CardHeader>
          <CardTitle>Invitation unavailable</CardTitle>
          <CardDescription>This link is invalid, expired or already used.</CardDescription>
        </CardHeader>
      ) : (
        <>
          <CardHeader>
            <CardTitle className="text-xl">Join {preview.data.workspace.name}</CardTitle>
            <CardDescription>
              You are invited as {preview.data.role === 'admin' ? 'an admin' : 'a member'}. The
              invitation expires on {formatDate(preview.data.expiresAt)}.
            </CardDescription>
          </CardHeader>
          <CardFooter className="flex-col gap-2">
            {viewer.isSuccess ? (
              <Button
                className="w-full"
                disabled={accept.isPending}
                onClick={() => void join(preview.data.workspace.slug)}
              >
                Join as {viewer.data.name}
              </Button>
            ) : (
              <>
                {options?.google && <GoogleButton redirect={redirect} />}
                <Button className="w-full" render={<Link to="/sign-up" search={{ redirect }} />}>
                  Create an account to join
                </Button>
                <Button
                  variant="ghost"
                  className="w-full"
                  render={<Link to="/sign-in" search={{ redirect }} />}
                >
                  I already have an account
                </Button>
              </>
            )}
          </CardFooter>
        </>
      )}
    </AuthCard>
  );
}
