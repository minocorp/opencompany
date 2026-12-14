import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@opencompany/ui/components/dialog';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from '@opencompany/ui/components/item';
import { ChannelIcon, channelsQuery } from '@/entities/channel';
import type { Workspace } from '@/entities/workspace';
import { errorMessage, orpc } from '@/shared/api';

export function BrowseChannelsDialog({
  workspace,
  open,
  onOpenChange,
}: {
  workspace: Workspace;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: channels = [] } = useQuery(channelsQuery(workspace.id));
  const join = useMutation(orpc.channels.join.mutationOptions());
  const available = channels.filter((channel) => !channel.joined && !channel.archivedAt);

  async function joinChannel(channelId: string) {
    try {
      await join.mutateAsync({ channelId });
      await queryClient.invalidateQueries({ queryKey: orpc.channels.key() });
      onOpenChange(false);
      await navigate({
        to: '/$workspace/c/$channelId',
        params: { workspace: workspace.slug, channelId },
      });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Browse channels</DialogTitle>
          <DialogDescription>Public channels you have not joined yet.</DialogDescription>
        </DialogHeader>
        <div className="-mx-2 max-h-96 overflow-y-auto">
          {available.length === 0 && (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">
              You are in every public channel.
            </p>
          )}
          {available.map((channel) => (
            <Item key={channel.id} size="sm">
              <ChannelIcon channel={channel} className="size-4 text-muted-foreground" />
              <ItemContent>
                <ItemTitle>{channel.name}</ItemTitle>
                {channel.topic && <ItemDescription>{channel.topic}</ItemDescription>}
              </ItemContent>
              <ItemActions>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={join.isPending}
                  onClick={() => void joinChannel(channel.id)}
                >
                  Join
                </Button>
              </ItemActions>
            </Item>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
