import type { ReactNode } from 'react';
import { ChannelIcon, type Channel } from '@/entities/channel';
import { MemberAvatar, type Member } from '@/entities/member';
import type { Workspace } from '@/entities/workspace';
import { useChannelActions } from '@/features/manage-channel';
import { ActionsMenu } from '@/shared/ui';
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
          <MemberAvatar member={peer} size="xs" />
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
      <ActionsMenu label="Channel options" actions={actions} />
      {dialogs}
    </PageHeader>
  );
}
