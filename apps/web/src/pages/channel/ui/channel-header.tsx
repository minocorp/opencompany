import { EllipsisIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@opencompany/ui/components/dropdown-menu';
import { ChannelIcon, type Channel } from '@/entities/channel';
import { MemberAvatar, type Member } from '@/entities/member';
import type { Workspace } from '@/entities/workspace';
import { useChannelActions } from '@/features/manage-channel';
import { DropdownMenuActions } from '@/shared/ui';
import { PageHeader } from '@/widgets/page-header';
import { FavoriteButton } from '@/features/favorite';
import { StartCallButton } from '@/features/call';

export function ChannelHeader({
  channel,
  label,
  workspace,
  viewerId,
  peer,
  tabs,
}: {
  channel: Channel;
  label: string;
  workspace: Workspace;
  viewerId: string;
  peer?: Member | undefined;
  tabs?: ReactNode;
}) {
  const { actions, dialogs } = useChannelActions(channel, workspace, viewerId);

  return (
    <PageHeader
      title={label}
      icon={
        peer ? (
          <MemberAvatar member={peer} className="size-5" />
        ) : (
          <ChannelIcon channel={channel} className="size-4 shrink-0 text-muted-foreground" />
        )
      }
      description={channel.topic}
      tabs={tabs}
    >
      {channel.joined && !channel.archivedAt && (
        <StartCallButton workspaceId={workspace.id} channelId={channel.id} />
      )}
      <FavoriteButton workspaceId={workspace.id} target={{ channelId: channel.id }} />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button size="icon-sm" variant="ghost" aria-label="Channel options" />}
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuActions actions={actions} />
        </DropdownMenuContent>
      </DropdownMenu>
      {dialogs}
    </PageHeader>
  );
}
