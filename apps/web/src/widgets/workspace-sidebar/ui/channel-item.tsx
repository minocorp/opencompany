import { Link } from '@tanstack/react-router';
import { BellOffIcon } from 'lucide-react';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
} from '@opencompany/ui/components/context-menu';
import {
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@opencompany/ui/components/sidebar';
import { cn } from '@opencompany/ui/lib/utils';
import { ChannelIcon, type Channel } from '@/entities/channel';
import { avatarUrl, StatusEmoji, UserAvatar, type Member } from '@/entities/member';
import type { Workspace } from '@/entities/workspace';
import { useChannelActions } from '@/features/manage-channel';
import { ContextMenuActions } from '@/shared/ui';

export function ChannelItem({
  channel,
  label,
  peer,
  online,
  active,
  workspace,
  viewerId,
  onNavigate,
}: {
  channel: Channel;
  label: string;
  peer: Member | undefined;
  online: boolean;
  active: boolean;
  workspace: Workspace;
  viewerId: string;
  onNavigate: () => void;
}) {
  const { actions, dialogs } = useChannelActions(channel, workspace, viewerId);

  return (
    <ContextMenu>
      <ContextMenuTrigger render={<SidebarMenuItem />}>
        <SidebarMenuButton
          isActive={active}
          render={
            <Link
              to="/$workspace/c/$channelId"
              params={{ workspace: workspace.slug, channelId: channel.id }}
            />
          }
          onClick={onNavigate}
          className={cn(
            'in-data-popup-open:ring-2 in-data-popup-open:ring-sidebar-ring',
            channel.muted
              ? 'text-sidebar-foreground/50'
              : channel.unreadCount > 0 && 'font-semibold text-sidebar-foreground',
          )}
        >
          {peer ? (
            <UserAvatar
              name={peer.name}
              kind={peer.kind}
              src={avatarUrl(peer.userId, peer.avatarId)}
              online={online}
              className="size-4 text-[0.5rem]"
            />
          ) : (
            <ChannelIcon channel={channel} />
          )}
          <span className="truncate">{label}</span>
          {peer && <StatusEmoji status={peer.status} />}
          {channel.muted && (
            <BellOffIcon className="ml-auto size-3.5 opacity-70" aria-label="Muted" />
          )}
        </SidebarMenuButton>
        {channel.mentionCount > 0 && <SidebarMenuBadge>{channel.mentionCount}</SidebarMenuBadge>}
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-44">
        <ContextMenuActions actions={actions} />
      </ContextMenuContent>
      {dialogs}
    </ContextMenu>
  );
}
