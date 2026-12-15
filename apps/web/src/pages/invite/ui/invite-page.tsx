import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@opencompany/ui/components/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@opencompany/ui/components/card';
import { Spinner } from '@opencompany/ui/components/spinner';
import { viewerQuery } from '@/entities/session';
import { workspacesQuery } from '@/entities/workspace';
import { authOptionsQuery, errorCode, errorMessage, googleSignInHref, orpc } from '@/shared/api';
import { formatDate } from '@/shared/lib';
import { GoogleMark } from '@/shared/ui';

export function InvitePage({ token }: { token: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const viewer = useQuery(viewerQuery());
  const preview = useQuery(orpc.invitations.preview.queryOptions({ input: { token } }));
  const accept = useMutation(orpc.invitations.accept.mutationOptions());
  const { data: options } = useQuery(authOptionsQuery());
  const redirect = `/invite/${token}`;

  async function join(slug: string) {
    try {
      await accept.mutateAsync({ token });
    } catch (error) {
      if (errorCode(error) !== 'CONFLICT') {
        toast.error(errorMessage(error));
        return;
      }
    }
    await queryClient.invalidateQueries({ queryKey: workspacesQuery().queryKey });
    await navigate({ to: '/$workspace', params: { workspace: slug } });
  }

  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <Card className="w-full max-w-sm bg-transparent ring-0">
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
                  {options?.google && (
                    <a
                      href={googleSignInHref({ redirect })}
                      className={buttonVariants({ variant: 'outline', className: 'w-full' })}
                    >
                      <GoogleMark className="size-4" />
                      Continue with Google
                    </a>
                  )}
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
      </Card>
    </main>
  );
}
