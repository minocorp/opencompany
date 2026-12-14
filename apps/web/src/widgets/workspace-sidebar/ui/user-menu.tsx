import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  KeyboardIcon,
  LogOutIcon,
  MonitorIcon,
  MoonIcon,
  SmileIcon,
  SunIcon,
  UserPenIcon,
} from 'lucide-react';
import { useState } from 'react';
import { useTheme } from 'next-themes';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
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
import { ProfileDialog } from './profile-dialog.tsx';
import { StatusDialog } from './status-dialog.tsx';
import { disablePush, NotificationsItem } from '@/features/push-notifications';
import { auth } from '@/shared/api';
import { openShortcuts } from '@/features/keyboard-shortcuts';

const themes = [
  { value: 'light', label: 'Light', icon: SunIcon },
  { value: 'dark', label: 'Dark', icon: MoonIcon },
  { value: 'system', label: 'System', icon: MonitorIcon },
];

export function UserMenu({ viewer, workspaceId }: { viewer: Viewer; workspaceId: string }) {
  const { theme, setTheme } = useTheme();
  const [dialog, setDialog] = useState<'profile' | 'status' | null>(null);
  const [opened, setOpened] = useState(0);
  const show = (next: 'profile' | 'status') => {
    setOpened((count) => count + 1);
    setDialog(next);
  };
  const close = (open: boolean) => !open && setDialog(null);
  const online = useOnline(workspaceId).has(viewer.id);
  const status = currentStatus(viewer.status);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function signOut() {
    await disablePush();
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
            <DropdownMenuItem onClick={() => show('status')}>
              <SmileIcon /> {status ? 'Update status' : 'Set a status'}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => show('profile')}>
              <UserPenIcon /> Edit profile
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Theme</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={theme ?? 'system'} onValueChange={setTheme}>
                {themes.map(({ value, label, icon: Icon }) => (
                  <DropdownMenuRadioItem key={value} value={value}>
                    <Icon /> {label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={openShortcuts}>
              <KeyboardIcon /> Keyboard shortcuts
            </DropdownMenuItem>
            <NotificationsItem />
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => void signOut()}>
              <LogOutIcon /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <ProfileDialog
          key={`profile-${opened}`}
          viewer={viewer}
          open={dialog === 'profile'}
          onOpenChange={close}
        />
        <StatusDialog
          key={`status-${opened}`}
          viewer={viewer}
          open={dialog === 'status'}
          onOpenChange={close}
        />
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
