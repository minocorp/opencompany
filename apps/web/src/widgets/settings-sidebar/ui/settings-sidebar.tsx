import { Link, useMatchRoute, useNavigate } from '@tanstack/react-router';
import {
  BotIcon,
  ChevronLeftIcon,
  KeyRoundIcon,
  ShieldIcon,
  SlidersHorizontalIcon,
  UserIcon,
  UsersIcon,
  WrenchIcon,
} from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@opencompany/ui/components/sidebar';
import type { Viewer } from '@/entities/session';
import { WorkspaceLogo, type Workspace } from '@/entities/workspace';
import { CallBar } from '@/features/call';
import { lastAppLocation } from '../model/app-location.ts';

const accountSections = [
  { to: '/$workspace/settings/profile', label: 'Profile', icon: UserIcon },
  { to: '/$workspace/settings/preferences', label: 'Preferences', icon: SlidersHorizontalIcon },
  { to: '/$workspace/settings/security', label: 'Security', icon: ShieldIcon },
  { to: '/$workspace/settings/api-keys', label: 'API keys', icon: KeyRoundIcon },
] as const;

const workspaceSections = [
  { to: '/$workspace/settings/general', label: 'General', icon: WrenchIcon },
  { to: '/$workspace/settings/members', label: 'Members', icon: UsersIcon },
  { to: '/$workspace/settings/bots', label: 'Bots', icon: BotIcon },
] as const;

function editing(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

export function SettingsSidebar({ workspace, viewer }: { workspace: Workspace; viewer: Viewer }) {
  const navigate = useNavigate();
  const matchRoute = useMatchRoute();
  const { setOpenMobile } = useSidebar();
  const closeMobile = () => setOpenMobile(false);
  const back = lastAppLocation(workspace.slug);
  const params = { workspace: workspace.slug };

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || editing(event.target)) return;
      if (document.querySelector('[role="dialog"], [role="menu"], [role="listbox"]')) return;
      void navigate({ href: back });
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate, back]);

  const group = (label: ReactNode, sections: typeof accountSections | typeof workspaceSections) => (
    <SidebarGroup>
      <SidebarGroupLabel className="gap-2">{label}</SidebarGroupLabel>
      <SidebarMenu>
        {sections.map(({ to, label: name, icon: Icon }) => (
          <SidebarMenuItem key={to}>
            <SidebarMenuButton
              isActive={Boolean(matchRoute({ to, params }))}
              render={<Link to={to} params={params} />}
              onClick={closeMobile}
            >
              <Icon /> {name}
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </SidebarGroup>
  );

  return (
    <Sidebar variant="inset">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              render={<Link to={back} />}
              onClick={closeMobile}
              className="font-medium"
              title="Back to app Esc"
            >
              <ChevronLeftIcon /> Back to app
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {viewer.kind === 'human' && group('Account', accountSections)}
        {group(
          <>
            <WorkspaceLogo workspace={workspace} className="size-4 text-[0.5rem]" />
            <span className="truncate">{workspace.name}</span>
          </>,
          workspaceSections,
        )}
      </SidebarContent>
      <SidebarFooter>
        <CallBar workspace={workspace} viewer={viewer} />
      </SidebarFooter>
    </Sidebar>
  );
}
