import { useQuery } from '@tanstack/react-query';
import { Link, useMatchRoute, useNavigate, useParams } from '@tanstack/react-router';
import {
  AtSignIcon,
  CircleUserRoundIcon,
  CompassIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  SquarePenIcon,
  UsersRoundIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Kbd } from '@opencompany/ui/components/kbd';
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
  useSidebar,
} from '@opencompany/ui/components/sidebar';
import { channelLabel, channelsQuery, type Channel } from '@/entities/channel';
import { teamsQuery } from '@/entities/issue';
import { useMembers, useOnline } from '@/entities/member';
import { mentionsQuery } from '@/entities/mention';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { modifierKey } from '@/shared/lib';
import { CreateChannelDialog } from '@/features/create-channel';
import { openCreateIssue } from '@/features/create-issue';
import { BrowseChannelsDialog } from './browse-channels-dialog.tsx';
import { ChannelItem } from './channel-item.tsx';
import { CreateTeamDialog } from './create-team-dialog.tsx';
import { NewDirectDialog } from './new-direct-dialog.tsx';
import { PageTree } from './page-tree.tsx';
import { UserMenu } from './user-menu.tsx';
import { WorkspaceSwitcher } from './workspace-switcher.tsx';

export function WorkspaceSidebar({ workspace, viewer }: { workspace: Workspace; viewer: Viewer }) {
  const navigate = useNavigate();
  const matchRoute = useMatchRoute();
  const { setOpenMobile } = useSidebar();
  const closeMobile = () => setOpenMobile(false);
  const { channelId, teamKey, documentId } = useParams({ strict: false });
  const { data: teams = [] } = useQuery(teamsQuery(workspace.id));
  const { data: channels = [] } = useQuery(channelsQuery(workspace.id));
  const { data: unreadMentions = [] } = useQuery(mentionsQuery(workspace.id, 'unread'));
  const members = useMembers(workspace.id);
  const online = useOnline(workspace.id);
  const [dialog, setDialog] = useState<'create' | 'browse' | 'direct' | 'team' | null>(null);
  const close = (open: boolean) => !open && setDialog(null);

  const joined = channels.filter((channel) => channel.joined && !channel.archivedAt);
  const rooms = joined.filter((channel) => channel.kind !== 'direct');
  const directs = joined.filter((channel) => channel.kind === 'direct');
  const nameOf = (userId: string) => members.byId.get(userId)?.name ?? 'Unknown';
  const params = { workspace: workspace.slug };

  useEffect(() => {
    const openSearch = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      void navigate({ to: '/$workspace/search', params: { workspace: workspace.slug } });
    };
    window.addEventListener('keydown', openSearch);
    return () => window.removeEventListener('keydown', openSearch);
  }, [navigate, workspace.slug]);

  const peerOf = (channel: Channel) => {
    if (channel.kind !== 'direct') return undefined;
    const others = channel.participantIds.filter((id) => id !== viewer.id);
    return others.length === 1 ? members.byId.get(others[0]!) : undefined;
  };

  const item = (channel: Channel) => {
    const peer = peerOf(channel);
    return (
      <ChannelItem
        key={channel.id}
        channel={channel}
        label={channelLabel(channel, viewer.id, nameOf)}
        peer={peer}
        online={peer ? online.has(peer.userId) : false}
        active={channel.id === channelId}
        workspace={workspace}
        viewerId={viewer.id}
        onNavigate={closeMobile}
      />
    );
  };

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
                onClick={() => {
                  closeMobile();
                  openCreateIssue();
                }}
              >
                <SquarePenIcon /> New issue
                <Kbd className="ml-auto [@media(hover:none)]:hidden">C</Kbd>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                isActive={Boolean(matchRoute({ to: '/$workspace/search', params }))}
                render={<Link to="/$workspace/search" params={params} />}
                onClick={closeMobile}
              >
                <SearchIcon /> Search
                <Kbd className="ml-auto [@media(hover:none)]:hidden">{modifierKey}K</Kbd>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                isActive={Boolean(matchRoute({ to: '/$workspace/mentions', params }))}
                render={<Link to="/$workspace/mentions" params={params} />}
                onClick={closeMobile}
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
                isActive={Boolean(matchRoute({ to: '/$workspace/settings', params }))}
                render={<Link to="/$workspace/settings" params={params} />}
                onClick={closeMobile}
              >
                <SettingsIcon /> Settings
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Issues</SidebarGroupLabel>
          <SidebarGroupAction title="Create team" onClick={() => setDialog('team')}>
            <PlusIcon />
          </SidebarGroupAction>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={Boolean(matchRoute({ to: '/$workspace/issues', params }))}
                  render={<Link to="/$workspace/issues" params={params} />}
                  onClick={closeMobile}
                >
                  <CircleUserRoundIcon /> My issues
                </SidebarMenuButton>
              </SidebarMenuItem>
              {teams.map((team) => (
                <SidebarMenuItem key={team.id}>
                  <SidebarMenuButton
                    isActive={team.key === teamKey?.toUpperCase()}
                    render={
                      <Link
                        to="/$workspace/team/$teamKey"
                        params={{ workspace: workspace.slug, teamKey: team.key }}
                      />
                    }
                    onClick={closeMobile}
                  >
                    <UsersRoundIcon /> <span className="truncate">{team.name}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <PageTree
          workspace={workspace}
          viewer={viewer}
          activeId={documentId}
          onNavigate={closeMobile}
        />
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
        <UserMenu viewer={viewer} workspaceId={workspace.id} />
      </SidebarFooter>
      <CreateChannelDialog
        workspaceId={workspace.id}
        open={dialog === 'create'}
        onOpenChange={close}
        onCreated={(channel) => {
          closeMobile();
          void navigate({
            to: '/$workspace/c/$channelId',
            params: { workspace: workspace.slug, channelId: channel.id },
          });
        }}
      />
      <BrowseChannelsDialog workspace={workspace} open={dialog === 'browse'} onOpenChange={close} />
      <CreateTeamDialog
        workspaceId={workspace.id}
        open={dialog === 'team'}
        onOpenChange={close}
        onCreated={(team) => {
          closeMobile();
          void navigate({
            to: '/$workspace/team/$teamKey',
            params: { workspace: workspace.slug, teamKey: team.key },
          });
        }}
      />
      <NewDirectDialog
        workspace={workspace}
        viewerId={viewer.id}
        open={dialog === 'direct'}
        onOpenChange={close}
      />
    </Sidebar>
  );
}
