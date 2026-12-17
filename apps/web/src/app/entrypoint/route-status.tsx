import { Link, useMatch, useRouter } from '@tanstack/react-router';
import { Button } from '@opencompany/ui/components/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@opencompany/ui/components/empty';
import { LoadError } from '@/shared/ui';
import { PageStatus } from '@/widgets/page-header';

/**
 * Inside a workspace the status is a page, so its header keeps the sidebar reachable. Anywhere
 * else, such as an unknown address or a failed sign-in check, there is no sidebar to offer.
 */
function useInWorkspace() {
  return useMatch({ from: '/_authenticated/$workspace', shouldThrow: false })?.status === 'success';
}

const notFoundCopy = {
  title: 'Page not found',
  description: 'This address does not lead anywhere. It may have moved or been removed.',
};

export function RouteNotFound({ data }: { data?: unknown }) {
  const inWorkspace = useInWorkspace();
  if (inWorkspace) return <PageStatus notFound={notFoundCopy} />;
  const missing = data === 'workspace';
  return (
    <main className="flex min-h-svh flex-col">
      <Empty className="flex-1">
        <EmptyHeader>
          <EmptyTitle>{missing ? 'Workspace not found' : notFoundCopy.title}</EmptyTitle>
          <EmptyDescription>
            {missing
              ? 'It may have been deleted, or you may not be a member.'
              : notFoundCopy.description}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button size="sm" variant="outline" render={<Link to="/" />}>
            Go home
          </Button>
        </EmptyContent>
      </Empty>
    </main>
  );
}

export function RouteError({ error, reset }: { error: unknown; reset: () => void }) {
  const router = useRouter();
  const inWorkspace = useInWorkspace();
  const retry = () => {
    void router.invalidate();
    reset();
  };
  if (inWorkspace) {
    return (
      <PageStatus query={{ isPending: false, error, refetch: retry }} notFound={notFoundCopy} />
    );
  }
  return (
    <main className="flex min-h-svh flex-col">
      <LoadError className="flex-1" onRetry={retry} />
    </main>
  );
}
