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
import { useState, type ComponentProps, type ReactElement, type ReactNode } from 'react';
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
import { Kbd } from '@opencompany/ui/components/kbd';
import { activeCallsQuery, callsAvailableQuery } from '@/entities/call';
import { channelLabel, channelsQuery, useOpenChannel, type Channel } from '@/entities/channel';
import { teamsQuery } from '@/entities/issue';
import { nameLookup, useMembers, useOnline } from '@/entities/member';
import { favoritesQuery } from '@/entities/favorite';
import { inboxUnreadQuery } from '@/entities/inbox';
import type { Viewer } from '@/entities/session';
import { TeamAvatar, type Workspace } from '@/entities/workspace';
import { CallBar } from '@/features/call';
import { CreateChannelDialog } from '@/features/create-channel';
import { openCreateIssue } from '@/features/create-issue';
import { useTitleBadge } from '@/shared/lib';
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
import { SidebarIconButton } from './sidebar-icon-button.tsx';
import { EmptyRow, SidebarSection } from './sidebar-section.tsx';
import { UserMenu } from './user-menu.tsx';
import { WorkspaceMenu } from './workspace-menu.tsx';

/** One of the sidebar's top links, with an optional badge on the right. */
function NavItem({
  link,
  active,
  onNavigate,
  className,
  badge,
  children,
}: {
  link: ReactElement;
  active: boolean;
  onNavigate: () => void;
  className?: string;
  badge?: ReactNode;
  children: ReactNode;
}) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton isActive={active} render={link} onClick={onNavigate} className={className}>
        {children}
      </SidebarMenuButton>
      {badge}
    </SidebarMenuItem>
  );
}

export function WorkspaceSidebar({ workspace, viewer }: { workspace: Workspace; viewer: Viewer }) {
  const navigate = useNavigate();
  const openChannel = useOpenChannel(workspace.slug);
  const matchRoute = useMatchRoute();
  const { setOpenMobile } = useSidebar();
  const closeMobile = () => setOpenMobile(false);
  const { channelId, teamKey, documentId, identifier } = useParams({ strict: false });
  const { data: teams = [], isPending: teamsPending } = useQuery(teamsQuery(workspace.id));
  const { data: channels = [], isPending: channelsPending } = useQuery(channelsQuery(workspace.id));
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
        <SidebarIconButton
          label="Search"
          nativeButton={false}
          render={<Link to="/$workspace/search" params={params} />}
          onClick={closeMobile}
        >
          <SearchIcon />
        </SidebarIconButton>
        <SidebarIconButton
          label="New issue"
          shortcut={<Kbd>C</Kbd>}
          onClick={() => {
            closeMobile();
            openCreateIssue();
          }}
        >
          <SquarePenIcon />
        </SidebarIconButton>
      </SidebarHeader>
      <SidebarContent className="gap-0">
        <SidebarGroup className="py-1">
          <SidebarMenu>
            <NavItem
              link={<Link to="/$workspace/inbox" params={params} />}
              active={Boolean(matchRoute({ to: '/$workspace/inbox', params }))}
              onNavigate={closeMobile}
              className={cn(unread > 0 && 'font-semibold text-sidebar-foreground')}
              badge={
                unread > 0 && (
                  <SidebarMenuBadge>
                    <span
                      role="img"
                      aria-label="Unread"
                      className="size-2 rounded-full bg-sidebar-primary"
                    />
                  </SidebarMenuBadge>
                )
              }
            >
              <InboxIcon /> Inbox
            </NavItem>
            <NavItem
              link={<Link to="/$workspace/issues" params={params} />}
              active={Boolean(matchRoute({ to: '/$workspace/issues', params }))}
              onNavigate={closeMobile}
            >
              <CircleUserRoundIcon /> My issues
            </NavItem>
            <NavItem
              link={<Link to="/$workspace/projects" params={params} />}
              active={Boolean(
                matchRoute({ to: '/$workspace/projects', params }) ||
                matchRoute({ to: '/$workspace/project/$projectId', params, fuzzy: true }),
              )}
              onNavigate={closeMobile}
            >
              <HexagonIcon /> Projects
            </NavItem>
            {callsAvailable?.available && (
              <NavItem
                link={<Link to="/$workspace/calls" params={params} />}
                active={Boolean(matchRoute({ to: '/$workspace/calls', params }))}
                onNavigate={closeMobile}
                badge={
                  liveCalls > 0 && (
                    <SidebarMenuBadge
                      role="img"
                      aria-label={`${liveCalls} live`}
                      className="text-success"
                    >
                      {liveCalls}
                    </SidebarMenuBadge>
                  )
                }
              >
                <HeadphonesIcon /> Calls
              </NavItem>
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
            <SidebarIconButton size="icon-xs" label="Create team" onClick={() => setDialog('team')}>
              <PlusIcon />
            </SidebarIconButton>
          }
        >
          {teams.map((team) => (
            <NavItem
              key={team.id}
              link={
                <Link
                  to="/$workspace/team/$teamKey"
                  params={{ workspace: workspace.slug, teamKey: team.key }}
                />
              }
              active={team.key === teamKey?.toUpperCase()}
              onNavigate={closeMobile}
            >
              <TeamAvatar team={team} />
              <span className="truncate">{team.name}</span>
            </NavItem>
          ))}
          {!teamsPending && teams.length === 0 && (
            <EmptyRow onClick={() => setDialog('team')}>
              <PlusIcon /> Create a team
            </EmptyRow>
          )}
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
          loaded={!channelsPending}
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
            <SidebarIconButton
              size="icon-xs"
              label="New message"
              onClick={() => setDialog('direct')}
            >
              <PlusIcon />
            </SidebarIconButton>
          }
        >
          {directs.map((channel) => renderChannel(channel))}
          {!channelsPending && directs.length === 0 && (
            <EmptyRow onClick={() => setDialog('direct')}>
              <PlusIcon /> New message
            </EmptyRow>
          )}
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
