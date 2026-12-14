import { Link } from '@tanstack/react-router';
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
import type { Workspace } from '@/entities/workspace';
import { useChannelActions } from '@/features/manage-channel';
import { ContextMenuActions } from '@/shared/ui';

export function ChannelItem({
  channel,
  label,
  active,
  workspace,
  viewerId,
  onNavigate,
}: {
  channel: Channel;
  label: string;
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
            channel.unreadCount > 0 && 'font-semibold text-sidebar-foreground',
          )}
        >
          <ChannelIcon channel={channel} />
          <span className="truncate">{label}</span>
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
