import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { orpc, type EventHandler } from '@/shared/api';
import { workspacesQuery, type Workspace } from '../api/workspaces.ts';

export const handleWorkspaceEvent: EventHandler = (event, { queryClient }) => {
  if (event.type === 'workspace.updated')
    void queryClient.invalidateQueries({ queryKey: orpc.workspaces.list.key() });
};

export function useWorkspaceSync(workspace: Workspace) {
  const router = useRouter();
  const movedTo = useRef<string | null>(null);
  const { data: workspaces } = useQuery(workspacesQuery());
  const current = workspaces?.find(({ id }) => id === workspace.id);
  const slug = current?.slug;
  const changed =
    current !== undefined &&
    (Object.keys(current) as (keyof Workspace)[]).some(
      (key) => key !== 'slug' && current[key] !== workspace[key],
    );

  useEffect(() => {
    if (!slug || slug === workspace.slug || movedTo.current === slug) return;
    movedTo.current = slug;
    const { pathname, searchStr } = router.state.location;
    void router.navigate({
      href: `/${slug}${pathname.slice(workspace.slug.length + 1)}${searchStr}`,
      replace: true,
    });
  }, [router, slug, workspace.slug]);

  useEffect(() => {
    if (changed && slug === workspace.slug) void router.invalidate();
  }, [router, changed, slug, workspace.slug]);
}
