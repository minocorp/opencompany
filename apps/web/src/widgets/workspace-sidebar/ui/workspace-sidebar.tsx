import { useQuery } from '@tanstack/react-query';
import { Link, useMatchRoute, useNavigate, useParams } from '@tanstack/react-router';
import {
  CircleUserRoundIcon,
  HeadphonesIcon,
  HexagonIcon,
  InboxIcon,
  PlusIcon,
  SearchIcon,
  SquarePenIcon,
} from 'lucide-react';
import { useState, type ComponentProps } from 'react';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@opencompany/ui/components/sidebar';
import { activeCallsQuery, callsAvailableQuery } from '@/entities/call';
import { channelLabel, channelsQuery, useOpenChannel, type Channel } from '@/entities/channel';
import { teamsQuery } from '@/entities/issue';
import { nameLookup, useMembers, useOnline } from '@/entities/member';
import { favoritesQuery } from '@/entities/favorite';
import { inboxUnreadQuery } from '@/entities/inbox';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { CallBar } from '@/features/call';
import { CreateChannelDialog } from '@/features/create-channel';
import { openCreateIssue } from '@/features/create-issue';
import { useTitleBadge } from '@/shared/lib';
import { avatarGradient } from '@opencompany/ui/components/avatar';
import { cn } from '@opencompany/ui/lib/utils';
import { byRecentActivity, needsAttention } from '../model/arrangement.ts';
import { usePersistedSet } from '../model/persisted-set.ts';
import { BrowseChannelsDialog } from './browse-channels-dialog.tsx';
import { ChannelItem } from './channel-item.tsx';
import { ChannelSections } from './channel-sections.tsx';
import { CreateTeamDialog } from './create-team-dialog.tsx';
import { FavoritesSection } from './favorites-section.tsx';
import { NewDirectDialog } from './new-direct-dialog.tsx';
import { PageTree } from './page-tree.tsx';
import { SectionAction, SidebarSection } from './sidebar-section.tsx';
import { UserMenu } from './user-menu.tsx';
import { WorkspaceMenu } from './workspace-menu.tsx';

const headerButton =
  'flex size-7 shrink-0 items-center justify-center rounded-md text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground [&>svg]:size-4';

export function WorkspaceSidebar({ workspace, viewer }: { workspace: Workspace; viewer: Viewer }) {
  const navigate = useNavigate();
  const openChannel = useOpenChannel(workspace.slug);
  const matchRoute = useMatchRoute();
  const { setOpenMobile } = useSidebar();
  const closeMobile = () => setOpenMobile(false);
  const { channelId, teamKey, documentId, identifier } = useParams({ strict: false });
  const { data: teams = [] } = useQuery(teamsQuery(workspace.id));
  const { data: channels = [] } = useQuery(channelsQuery(workspace.id));
  const { data: favorites = [] } = useQuery(favoritesQuery(workspace.id));
  const { data: callsAvailable } = useQuery(callsAvailableQuery());
  const { data: activeCalls = [] } = useQuery({
    ...activeCallsQuery(workspace.id),
    enabled: callsAvailable?.available === true,
  });
  const liveCalls = activeCalls.length;
  const callIn = new Map(
    activeCalls.flatMap((call) => (call.channelId ? [[call.channelId, call]] : [])),
  );
  const { data: { count: unread } = { count: 0 } } = useQuery(inboxUnreadQuery(workspace.id));
  const members = useMembers(workspace.id);
  const online = useOnline(workspace.id);
  const { items: collapsed, toggle } = usePersistedSet('opencompany:collapsed-sections');
  const [dialog, setDialog] = useState<'browse' | 'direct' | 'team' | null>(null);
  const [creating, setCreating] = useState<{ categoryId: string | null } | null>(null);
  const close = (open: boolean) => !open && setDialog(null);

  const favoriteChannels = new Set(favorites.flatMap(({ channelId }) => channelId ?? []));
  const listed = channels.filter(
    (channel) => channel.joined && !channel.archivedAt && !favoriteChannels.has(channel.id),
  );
  const rooms = listed.filter((channel) => channel.kind !== 'direct');
  const directs = listed
    .filter(
      (channel) =>
        channel.kind === 'direct' &&
        (!channel.hidden || channel.id === channelId || needsAttention(channel)),
    )
    .toSorted(byRecentActivity);
  const nameOf = nameLookup(members.byId);
  const params = { workspace: workspace.slug };
  const directUnread = channels.filter(
    (channel) =>
      channel.kind === 'direct' && channel.joined && !channel.muted && channel.unreadCount > 0,
  ).length;
  useTitleBadge(unread + directUnread);
  const section = (id: string) => ({ collapsed: collapsed.has(id), onToggle: () => toggle(id) });

  const peerOf = (channel: Channel) => {
    if (channel.kind !== 'direct') return undefined;
    const others = channel.participantIds.filter((id) => id !== viewer.id);
    return others.length === 1 ? members.byId.get(others[0]!) : undefined;
  };

  const renderChannel = (channel: Channel, itemProps?: ComponentProps<'li'>) => {
    const peer = peerOf(channel);
    return (
      <ChannelItem
        key={channel.id}
        channel={channel}
        label={channelLabel(channel, viewer.id, nameOf)}
        peer={peer}
        online={peer ? online.has(peer.userId) : false}
        active={channel.id === channelId}
        call={callIn.get(channel.id)}
        workspace={workspace}
        viewerId={viewer.id}
        onNavigate={closeMobile}
        {...(itemProps && { itemProps })}
      />
    );
  };

  const directPeek = directs.filter(
    (channel) => channel.id === channelId || needsAttention(channel),
  );

  return (
    <Sidebar variant="inset">
      <SidebarHeader className="flex-row items-center gap-1">
        <WorkspaceMenu workspace={workspace} />
        <Link
          to="/$workspace/search"
          params={params}
          aria-label="Search"
          title="Search"
          className={headerButton}
          onClick={closeMobile}
        >
          <SearchIcon />
        </Link>
        <button
          type="button"
          aria-label="New issue"
          title="New issue C"
          className={headerButton}
          onClick={() => {
            closeMobile();
            openCreateIssue();
          }}
        >
          <SquarePenIcon />
        </button>
      </SidebarHeader>
      <SidebarContent className="gap-0">
        <SidebarGroup className="py-1">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                isActive={Boolean(matchRoute({ to: '/$workspace/inbox', params }))}
                render={<Link to="/$workspace/inbox" params={params} />}
                onClick={closeMobile}
                className={cn(unread > 0 && 'font-semibold text-sidebar-foreground')}
              >
                <InboxIcon /> Inbox
              </SidebarMenuButton>
              {unread > 0 && (
                <SidebarMenuBadge>
                  <span
                    role="img"
                    aria-label="Unread"
                    className="size-2 rounded-full bg-sidebar-primary"
                  />
                </SidebarMenuBadge>
              )}
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                isActive={Boolean(matchRoute({ to: '/$workspace/issues', params }))}
                render={<Link to="/$workspace/issues" params={params} />}
                onClick={closeMobile}
              >
                <CircleUserRoundIcon /> My issues
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                isActive={Boolean(
                  matchRoute({ to: '/$workspace/projects', params }) ||
                  matchRoute({ to: '/$workspace/project/$projectId', params, fuzzy: true }),
                )}
                render={<Link to="/$workspace/projects" params={params} />}
                onClick={closeMobile}
              >
                <HexagonIcon /> Projects
              </SidebarMenuButton>
            </SidebarMenuItem>
            {callsAvailable?.available && (
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={Boolean(matchRoute({ to: '/$workspace/calls', params }))}
                  render={<Link to="/$workspace/calls" params={params} />}
                  onClick={closeMobile}
                >
                  <HeadphonesIcon /> Calls
                  {liveCalls > 0 && (
                    <span className="ml-auto flex items-center gap-1 text-xs text-success">
                      <span className="size-1.5 rounded-full bg-success" />
                      {liveCalls}
                    </span>
                  )}
                </SidebarMenuButton>
              </SidebarMenuItem>
            )}
          </SidebarMenu>
        </SidebarGroup>
        <FavoritesSection
          workspace={workspace}
          channels={channels}
          active={{ channelId, documentId, identifier }}
          onNavigate={closeMobile}
          renderChannel={renderChannel}
          {...section('favorites')}
        />
        <SidebarSection
          label="Teams"
          {...section('teams')}
          action={
            <SectionAction label="Create team" onClick={() => setDialog('team')}>
              <PlusIcon />
            </SectionAction>
          }
        >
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
                <span
                  aria-hidden
                  className="size-4 shrink-0 rounded-[28%]"
                  style={{ backgroundImage: avatarGradient(team.id) }}
                />
                <span className="truncate">{team.name}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarSection>
        <PageTree
          workspace={workspace}
          viewer={viewer}
          activeId={documentId}
          onNavigate={closeMobile}
          {...section('pages')}
        />
        <ChannelSections
          workspace={workspace}
          rooms={rooms}
          activeId={channelId}
          isCollapsed={(id) => collapsed.has(id)}
          onToggle={toggle}
          onCreateChannel={(categoryId) => setCreating({ categoryId })}
          onBrowse={() => setDialog('browse')}
          render={renderChannel}
        />
        <SidebarSection
          label="Direct messages"
          {...section('directs')}
          peek={directPeek.length > 0 ? directPeek.map((channel) => renderChannel(channel)) : null}
          action={
            <SectionAction label="New message" onClick={() => setDialog('direct')}>
              <PlusIcon />
            </SectionAction>
          }
        >
          {directs.map((channel) => renderChannel(channel))}
        </SidebarSection>
      </SidebarContent>
      <SidebarFooter>
        <CallBar workspace={workspace} viewer={viewer} />
        <UserMenu viewer={viewer} workspaceId={workspace.id} workspaceSlug={workspace.slug} />
      </SidebarFooter>
      <CreateChannelDialog
        key={creating?.categoryId ?? 'none'}
        workspaceId={workspace.id}
        categoryId={creating?.categoryId ?? null}
        open={creating !== null}
        onOpenChange={(open) => !open && setCreating(null)}
        onCreated={(channel) => {
          closeMobile();
          void openChannel(channel.id);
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
