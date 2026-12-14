import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArchiveIcon,
  BellIcon,
  BellOffIcon,
  CheckCheckIcon,
  EyeOffIcon,
  FolderInputIcon,
  LinkIcon,
  LogOutIcon,
  SettingsIcon,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@opencompany/ui/components/confirm-dialog';
import { categoriesQuery, channelLink, type Channel } from '@/entities/channel';
import type { Workspace } from '@/entities/workspace';
import { errorMessage, orpc } from '@/shared/api';
import { copyText } from '@/shared/lib';
import { menuActions } from '@/shared/ui';
import { ChannelSettingsDialog } from './channel-settings-dialog.tsx';

export function useChannelActions(channel: Channel, workspace: Workspace, viewerId: string) {
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<'settings' | 'archive' | null>(null);
  const [opened, setOpened] = useState(0);
  const show = (next: 'settings' | 'archive') => {
    setOpened((count) => count + 1);
    setDialog(next);
  };
  const close = (open: boolean) => !open && setDialog(null);
  const options = {
    onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.channels.key() }),
    onError: (error: unknown) => toast.error(errorMessage(error)),
  };
  const markRead = useMutation(orpc.channels.markRead.mutationOptions(options));
  const leave = useMutation(orpc.channels.leave.mutationOptions(options));
  const setMuted = useMutation(orpc.channels.setMuted.mutationOptions(options));
  const archive = useMutation(orpc.channels.archive.mutationOptions(options));
  const move = useMutation(orpc.channels.move.mutationOptions(options));
  const hide = useMutation(orpc.channels.setHidden.mutationOptions(options));

  const target = { channelId: channel.id };
  const room = channel.kind !== 'direct';
  const unread = channel.joined && (channel.unreadCount > 0 || channel.mentionCount > 0);
  const active = channel.joined && !channel.archivedAt;
  const canManage = workspace.role !== 'member' || channel.createdBy === viewerId;
  const canArchive = room && !channel.archivedAt && canManage;
  const { data: categories = [] } = useQuery({
    ...categoriesQuery(workspace.id),
    enabled: room && canManage,
  });

  const actions = menuActions(
    unread && {
      label: 'Mark as read',
      icon: CheckCheckIcon,
      onSelect: () => markRead.mutate(target),
    },
    channel.joined && {
      label: channel.muted ? 'Unmute' : 'Mute',
      icon: channel.muted ? BellIcon : BellOffIcon,
      onSelect: () => setMuted.mutate({ ...target, muted: !channel.muted }),
    },
    room &&
      active && { label: 'Channel settings', icon: SettingsIcon, onSelect: () => show('settings') },
    room &&
      active &&
      canManage &&
      categories.length > 0 && {
        label: 'Move to category',
        icon: FolderInputIcon,
        choices: {
          value: channel.categoryId ?? '',
          options: [
            { value: '', label: 'No category' },
            ...categories.map((category) => ({ value: category.id, label: category.name })),
          ],
          onChoose: (categoryId: string) =>
            move.mutate({ ...target, categoryId: categoryId || null }),
        },
      },
    !room &&
      channel.joined && {
        label: 'Hide conversation',
        icon: EyeOffIcon,
        onSelect: () => hide.mutate({ ...target, hidden: true }),
      },
    {
      label: 'Copy link',
      icon: LinkIcon,
      onSelect: () => void copyText(channelLink(workspace.slug, channel.id), 'Link copied'),
    },
    room &&
      channel.joined && {
        label: 'Leave channel',
        icon: LogOutIcon,
        onSelect: () => leave.mutate(target),
      },
    canArchive && {
      label: 'Archive channel',
      icon: ArchiveIcon,
      destructive: true,
      onSelect: () => show('archive'),
    },
  );

  const dialogs = (
    <>
      {room && (
        <ChannelSettingsDialog
          key={opened}
          channel={channel}
          canRename={canManage}
          canMove={canManage}
          open={dialog === 'settings'}
          onOpenChange={close}
        />
      )}
      <ConfirmDialog
        open={dialog === 'archive'}
        onOpenChange={close}
        title={`Archive #${channel.name}?`}
        description="Nobody can post in it anymore. Its history stays readable."
        confirm="Archive channel"
        onConfirm={() => archive.mutate(target)}
      />
    </>
  );

  const openSettings = room && active && canManage ? () => show('settings') : undefined;

  return { actions, dialogs, openSettings };
}
