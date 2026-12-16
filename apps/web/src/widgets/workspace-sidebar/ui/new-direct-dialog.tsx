import { useMutation } from '@tanstack/react-query';
import { CheckIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@opencompany/ui/components/command';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@opencompany/ui/components/dialog';
import { useOpenChannel } from '@/entities/channel';
import { MemberAvatar, StatusEmoji, useMembers, useOnline } from '@/entities/member';
import type { Workspace } from '@/entities/workspace';
import { orpc, toastError } from '@/shared/api';

export function NewDirectDialog({
  workspace,
  viewerId,
  open,
  onOpenChange,
}: {
  workspace: Workspace;
  viewerId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const openChannel = useOpenChannel(workspace.slug);
  const members = useMembers(workspace.id);
  const online = useOnline(workspace.id);
  const [selected, setSelected] = useState<string[]>([]);
  const openDirect = useMutation(orpc.channels.openDirect.mutationOptions());
  const others = members.list.filter((member) => member.userId !== viewerId);

  function setOpen(next: boolean) {
    if (!next) setSelected([]);
    onOpenChange(next);
  }

  function toggle(userId: string) {
    setSelected((current) =>
      current.includes(userId) ? current.filter((id) => id !== userId) : [...current, userId],
    );
  }

  async function start() {
    try {
      const channel = await openDirect.mutateAsync({
        workspaceId: workspace.id,
        userIds: selected,
      });
      setOpen(false);
      await openChannel(channel.id);
    } catch (error) {
      toastError(error);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New conversation</DialogTitle>
          <DialogDescription>Pick up to eight people or bots.</DialogDescription>
        </DialogHeader>
        <Command className="rounded-lg">
          <CommandInput placeholder="Search people" />
          <CommandList>
            <CommandEmpty>No one found.</CommandEmpty>
            {others.map((member) => (
              <CommandItem
                key={member.userId}
                value={`${member.name} ${member.email ?? ''}`}
                onSelect={() => toggle(member.userId)}
                disabled={!selected.includes(member.userId) && selected.length >= 8}
              >
                <MemberAvatar
                  member={member}
                  online={online.has(member.userId)}
                  className="size-6"
                />
                <StatusEmoji status={member.status} />
                {member.name}
                {selected.includes(member.userId) && <CheckIcon className="ml-auto" />}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
        <DialogFooter>
          <Button
            disabled={selected.length === 0 || openDirect.isPending}
            onClick={() => void start()}
          >
            Open conversation
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
