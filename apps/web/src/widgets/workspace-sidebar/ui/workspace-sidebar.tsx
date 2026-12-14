import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { AtSignIcon, CompassIcon, PlusIcon, SettingsIcon } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@opencompany/ui/lib/utils';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@opencompany/ui/components/sidebar';
import { ChannelIcon, channelLabel, channelsQuery, type Channel } from '@/entities/channel';
import { useMembers } from '@/entities/member';
import { mentionsQuery } from '@/entities/mention';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { CreateChannelDialog } from '@/features/create-channel';
import { BrowseChannelsDialog } from './browse-channels-dialog.tsx';
import { NewDirectDialog } from './new-direct-dialog.tsx';
import { UserMenu } from './user-menu.tsx';
import { WorkspaceSwitcher } from './workspace-switcher.tsx';

export function WorkspaceSidebar({ workspace, viewer }: { workspace: Workspace; viewer: Viewer }) {
  const navigate = useNavigate();
  const { channelId } = useParams({ strict: false });
  const { data: channels = [] } = useQuery(channelsQuery(workspace.id));
  const { data: unreadMentions = [] } = useQuery(mentionsQuery(workspace.id, 'unread'));
  const members = useMembers(workspace.id);
  const [dialog, setDialog] = useState<'create' | 'browse' | 'direct' | null>(null);
  const close = (open: boolean) => !open && setDialog(null);

  const joined = channels.filter((channel) => channel.joined && !channel.archivedAt);
  const rooms = joined.filter((channel) => channel.kind !== 'direct');
  const directs = joined.filter((channel) => channel.kind === 'direct');
  const nameOf = (userId: string) => members.byId.get(userId)?.name ?? 'Unknown';

  const item = (channel: Channel) => (
    <SidebarMenuItem key={channel.id}>
      <SidebarMenuButton
        isActive={channel.id === channelId}
        render={
          <Link
            to="/$workspace/c/$channelId"
            params={{ workspace: workspace.slug, channelId: channel.id }}
          />
        }
        className={cn(channel.unreadCount > 0 && 'font-semibold text-sidebar-foreground')}
      >
        <ChannelIcon channel={channel} />
        <span className="truncate">{channelLabel(channel, viewer.id, nameOf)}</span>
      </SidebarMenuButton>
      {channel.mentionCount > 0 && <SidebarMenuBadge>{channel.mentionCount}</SidebarMenuBadge>}
    </SidebarMenuItem>
  );

  return (
    <Sidebar variant="inset">
      <SidebarHeader>
        <WorkspaceSwitcher workspace={workspace} />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                render={<Link to="/$workspace/mentions" params={{ workspace: workspace.slug }} />}
              >
                <AtSignIcon /> Mentions
              </SidebarMenuButton>
              {unreadMentions.length > 0 && (
                <SidebarMenuBadge>{unreadMentions.length}</SidebarMenuBadge>
              )}
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton onClick={() => setDialog('browse')}>
                <CompassIcon /> Browse channels
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                render={<Link to="/$workspace/settings" params={{ workspace: workspace.slug }} />}
              >
                <SettingsIcon /> Settings
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Channels</SidebarGroupLabel>
          <SidebarGroupAction title="Create channel" onClick={() => setDialog('create')}>
            <PlusIcon />
          </SidebarGroupAction>
          <SidebarGroupContent>
            <SidebarMenu>{rooms.map(item)}</SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Direct messages</SidebarGroupLabel>
          <SidebarGroupAction title="New conversation" onClick={() => setDialog('direct')}>
            <PlusIcon />
          </SidebarGroupAction>
          <SidebarGroupContent>
            <SidebarMenu>{directs.map(item)}</SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <UserMenu viewer={viewer} />
      </SidebarFooter>
      <CreateChannelDialog
        workspaceId={workspace.id}
        open={dialog === 'create'}
        onOpenChange={close}
        onCreated={(channel) =>
          void navigate({
            to: '/$workspace/c/$channelId',
            params: { workspace: workspace.slug, channelId: channel.id },
          })
        }
      />
      <BrowseChannelsDialog workspace={workspace} open={dialog === 'browse'} onOpenChange={close} />
      <NewDirectDialog
        workspace={workspace}
        viewerId={viewer.id}
        open={dialog === 'direct'}
        onOpenChange={close}
      />
    </Sidebar>
  );
}
