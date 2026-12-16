import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { KeyboardIcon, LogOutIcon, SettingsIcon, SmileIcon } from 'lucide-react';
import { useState } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@opencompany/ui/components/dropdown-menu';
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@opencompany/ui/components/sidebar';
import { avatarUrl, currentStatus, UserAvatar, useOnline } from '@/entities/member';
import type { Viewer } from '@/entities/session';
import { StatusDialog } from './status-dialog.tsx';
import { disablePush } from '@/features/push-notifications';
import { auth, toastError } from '@/shared/api';
import { openShortcuts } from '@/features/keyboard-shortcuts';

export function UserMenu({
  viewer,
  workspaceId,
  workspaceSlug,
}: {
  viewer: Viewer;
  workspaceId: string;
  workspaceSlug: string;
}) {
  const [statusOpen, setStatusOpen] = useState(false);
  const [opened, setOpened] = useState(0);
  const online = useOnline(workspaceId).has(viewer.id);
  const status = currentStatus(viewer.status);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function signOut() {
    await disablePush().catch(() => undefined);
    await auth.signOut();
    queryClient.clear();
    await navigate({ to: '/sign-in' });
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton size="lg" />}>
            <UserAvatar
              name={viewer.name}
              seed={viewer.id}
              kind={viewer.kind}
              src={avatarUrl(viewer.id, viewer.avatarId)}
              online={online}
              className="size-8"
            />
            <span className="grid min-w-0 text-left leading-tight">
              <span className="truncate font-medium">{viewer.name}</span>
              <span className="flex min-w-0 gap-1 text-xs text-muted-foreground">
                {status?.emoji && <span>{status.emoji}</span>}
                <span className="truncate">{status ? status.text : viewer.email}</span>
              </span>
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" className="min-w-56">
            <DropdownMenuItem
              onClick={() => {
                setOpened((count) => count + 1);
                setStatusOpen(true);
              }}
            >
              <SmileIcon /> {status ? 'Update status' : 'Set a status'}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              render={
                <Link to="/$workspace/settings/profile" params={{ workspace: workspaceSlug }} />
              }
            >
              <SettingsIcon /> Settings
            </DropdownMenuItem>
            <DropdownMenuItem onClick={openShortcuts}>
              <KeyboardIcon /> Keyboard shortcuts
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => void signOut().catch(toastError)}>
              <LogOutIcon /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <StatusDialog key={opened} viewer={viewer} open={statusOpen} onOpenChange={setStatusOpen} />
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
