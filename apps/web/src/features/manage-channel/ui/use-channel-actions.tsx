import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArchiveIcon, CheckCheckIcon, LinkIcon, LogOutIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@opencompany/ui/components/confirm-dialog';
import { channelLink, type Channel } from '@/entities/channel';
import type { Workspace } from '@/entities/workspace';
import { errorMessage, orpc } from '@/shared/api';
import { copyText } from '@/shared/lib';
import { menuActions } from '@/shared/ui';

export function useChannelActions(channel: Channel, workspace: Workspace, viewerId: string) {
  const queryClient = useQueryClient();
  const [archiving, setArchiving] = useState(false);
  const options = {
    onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.channels.key() }),
    onError: (error: unknown) => toast.error(errorMessage(error)),
  };
  const markRead = useMutation(orpc.channels.markRead.mutationOptions(options));
  const leave = useMutation(orpc.channels.leave.mutationOptions(options));
  const archive = useMutation(orpc.channels.archive.mutationOptions(options));

  const target = { channelId: channel.id };
  const room = channel.kind !== 'direct';
  const unread = channel.joined && (channel.unreadCount > 0 || channel.mentionCount > 0);
  const canArchive =
    room && !channel.archivedAt && (workspace.role !== 'member' || channel.createdBy === viewerId);

  const actions = menuActions(
    unread && {
      label: 'Mark as read',
      icon: CheckCheckIcon,
      onSelect: () => markRead.mutate(target),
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
      onSelect: () => setArchiving(true),
    },
  );

  const dialogs = (
    <ConfirmDialog
      open={archiving}
      onOpenChange={setArchiving}
      title={`Archive #${channel.name}?`}
      description="Nobody can post in it anymore. Its history stays readable."
      confirm="Archive channel"
      onConfirm={() => archive.mutate(target)}
    />
  );

  return { actions, dialogs };
}
