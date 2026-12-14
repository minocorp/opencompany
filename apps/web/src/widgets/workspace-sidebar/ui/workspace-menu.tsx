import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { CheckIcon, ChevronDownIcon, PlusIcon, SettingsIcon, UserPlusIcon } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@opencompany/ui/components/dropdown-menu';
import { SidebarMenuButton } from '@opencompany/ui/components/sidebar';
import { WorkspaceLogo, workspacesQuery, type Workspace } from '@/entities/workspace';

export function WorkspaceMenu({ workspace }: { workspace: Workspace }) {
  const { data: workspaces = [] } = useQuery(workspacesQuery());
  const params = { workspace: workspace.slug };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<SidebarMenuButton className="w-auto min-w-0 flex-1 font-semibold" />}
      >
        <WorkspaceLogo workspace={workspace} className="size-5 text-[0.6875rem]" />
        <span className="truncate">{workspace.name}</span>
        <ChevronDownIcon className="size-3.5! text-sidebar-foreground/60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-60">
        <DropdownMenuItem render={<Link to="/$workspace/settings/general" params={params} />}>
          <SettingsIcon /> Settings
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link to="/$workspace/settings/members" params={params} />}>
          <UserPlusIcon /> Invite people
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
          {workspaces.map((item) => (
            <DropdownMenuItem
              key={item.id}
              render={<Link to="/$workspace" params={{ workspace: item.slug }} />}
            >
              <WorkspaceLogo workspace={item} className="size-5 text-[0.6875rem]" />
              <span className="truncate">{item.name}</span>
              {item.id === workspace.id && <CheckIcon className="ml-auto" />}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem render={<Link to="/new" />}>
            <PlusIcon /> Create workspace
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
