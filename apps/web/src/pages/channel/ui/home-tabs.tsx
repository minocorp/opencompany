import { Link } from '@tanstack/react-router';
import { cn } from '@opencompany/ui/lib/utils';
import type { Workspace } from '@/entities/workspace';

const tabClass = (active: boolean) =>
  cn(
    'rounded-md px-2 py-1 text-sm',
    active ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground',
  );

export function HomeTabs({
  workspace,
  channelId,
  tab,
}: {
  workspace: Workspace;
  channelId: string;
  tab: 'home' | undefined;
}) {
  const params = { workspace: workspace.slug, channelId };
  return (
    <nav aria-label="Bot views" className="mr-2 flex items-center gap-0.5">
      <Link
        to="/$workspace/c/$channelId"
        params={params}
        search={{ tab: 'home' }}
        className={tabClass(tab === 'home')}
      >
        Home
      </Link>
      <Link
        to="/$workspace/c/$channelId"
        params={params}
        search={{}}
        className={tabClass(tab !== 'home')}
      >
        Messages
      </Link>
    </nav>
  );
}
