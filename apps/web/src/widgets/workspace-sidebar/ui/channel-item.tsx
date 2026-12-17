import { Link } from '@tanstack/react-router';
import { BellOffIcon, HeadphonesIcon, SettingsIcon, StarIcon, StarOffIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
} from '@opencompany/ui/components/context-menu';
import {
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@opencompany/ui/components/sidebar';
import { cn } from '@opencompany/ui/lib/utils';
import type { Call } from '@/entities/call';
import { ChannelIcon, type Channel } from '@/entities/channel';
import { avatarUrl, StatusEmoji, UserAvatar, type Member } from '@/entities/member';
import type { Workspace } from '@/entities/workspace';
import { useFavorite } from '@/features/favorite';
import { useChannelActions } from '@/features/manage-channel';
import { ContextMenuActions, menuActions } from '@/shared/ui';

export function ChannelItem({
  channel,
  label,
  peer,
  online,
  active,
  call,
  workspace,
  viewerId,
  onNavigate,
  itemProps,
}: {
  channel: Channel;
  label: string;
  peer: Member | undefined;
  online: boolean;
  active: boolean;
  /** The call going on here, if any. */
  call?: Call | undefined;
  workspace: Workspace;
  viewerId: string;
  onNavigate: () => void;
  itemProps?: ComponentProps<'li'>;
}) {
  const { actions, dialogs, openSettings } = useChannelActions(channel, workspace, viewerId);
  const yieldsToSettings =
    openSettings && 'group-focus-within/menu-item:opacity-0 group-hover/menu-item:opacity-0';
  const favorite = useFavorite(workspace.id, { channelId: channel.id });
  const allActions = menuActions(
    {
      label: favorite.favorite ? 'Remove from favorites' : 'Add to favorites',
      icon: favorite.favorite ? StarOffIcon : StarIcon,
      onSelect: favorite.toggle,
    },
    ...actions,
  );

  return (
    <ContextMenu>
      <ContextMenuTrigger render={<SidebarMenuItem {...itemProps} />}>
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
            'in-data-popup-open:bg-sidebar-accent',
            channel.muted
              ? 'text-sidebar-foreground/50'
              : channel.unreadCount > 0 && 'font-semibold text-sidebar-foreground',
          )}
        >
          {peer ? (
            <UserAvatar
              name={peer.name}
              seed={peer.userId}
              kind={peer.kind}
              src={avatarUrl(peer.userId, peer.avatarId)}
              online={online}
              className="size-4"
            />
          ) : (
            <ChannelIcon channel={channel} />
          )}
          <span className="truncate">{label}</span>
          {peer && <StatusEmoji status={peer.status} />}
          {call && <LiveCall call={call} />}
          {channel.muted && (
            <BellOffIcon
              className={cn('ml-auto size-3.5 opacity-70', yieldsToSettings)}
              aria-label="Muted"
            />
          )}
        </SidebarMenuButton>
        {channel.mentionCount > 0 && (
          <SidebarMenuBadge className={cn(yieldsToSettings)}>
            {channel.mentionCount > 99 ? '99+' : channel.mentionCount}
          </SidebarMenuBadge>
        )}
        {openSettings && (
          <SidebarMenuAction
            showOnHover
            aria-label={`${label} settings`}
            title="Channel settings"
            onClick={openSettings}
          >
            <SettingsIcon />
          </SidebarMenuAction>
        )}
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-44">
        <ContextMenuActions actions={allActions} />
      </ContextMenuContent>
      {dialogs}
    </ContextMenu>
  );
}

function LiveCall({ call }: { call: Call }) {
  const present = call.participants.filter(({ present }) => present).length;
  if (present === 0) return null;
  return (
    <span
      role="img"
      aria-label={`Call going on, ${present} in it`}
      className="flex shrink-0 items-center gap-0.5 text-xs font-medium text-success tabular-nums"
    >
      <HeadphonesIcon className="size-3.5" />
      {present}
    </span>
  );
}
