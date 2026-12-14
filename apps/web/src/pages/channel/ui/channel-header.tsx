import { useMutation, useQueryClient } from '@tanstack/react-query';
import { EllipsisIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@opencompany/ui/components/dropdown-menu';
import { ChannelIcon, type Channel } from '@/entities/channel';
import { errorMessage, orpc } from '@/shared/api';
import { PageHeader } from '@/widgets/page-header';

export function ChannelHeader({
  channel,
  label,
  canArchive,
}: {
  channel: Channel;
  label: string;
  canArchive: boolean;
}) {
  const queryClient = useQueryClient();
  const options = {
    onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.channels.key() }),
    onError: (error: unknown) => toast.error(errorMessage(error)),
  };
  const leave = useMutation(orpc.channels.leave.mutationOptions(options));
  const archive = useMutation(orpc.channels.archive.mutationOptions(options));
  const canLeave = channel.joined && channel.kind !== 'direct';
  const archivable = canArchive && channel.kind !== 'direct' && !channel.archivedAt;

  return (
    <PageHeader
      title={label}
      icon={<ChannelIcon channel={channel} className="size-4 shrink-0 text-muted-foreground" />}
      description={channel.topic}
    >
      {(canLeave || archivable) && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button size="icon-sm" variant="ghost" aria-label="Channel options" />}
          >
            <EllipsisIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-44">
            {canLeave && (
              <DropdownMenuItem onClick={() => leave.mutate({ channelId: channel.id })}>
                Leave channel
              </DropdownMenuItem>
            )}
            {archivable && (
              <DropdownMenuItem
                variant="destructive"
                onClick={() => archive.mutate({ channelId: channel.id })}
              >
                Archive channel
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </PageHeader>
  );
}
