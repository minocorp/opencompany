import { Link } from '@tanstack/react-router';
import type { Workspace } from '@/entities/workspace';
import { PageTab } from '@/widgets/page-header';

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
    <>
      <PageTab
        active={tab === 'home'}
        render={<Link to="/$workspace/c/$channelId" params={params} search={{ tab: 'home' }} />}
      >
        Home
      </PageTab>
      <PageTab
        active={tab !== 'home'}
        render={<Link to="/$workspace/c/$channelId" params={params} search={{}} />}
      >
        Messages
      </PageTab>
    </>
  );
}
