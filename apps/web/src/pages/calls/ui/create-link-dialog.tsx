import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import { Checkbox } from '@opencompany/ui/components/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@opencompany/ui/components/dialog';
import { Input } from '@opencompany/ui/components/input';
import { Label } from '@opencompany/ui/components/label';
import { callLinkUrl } from '@/entities/call';
import { errorMessage, orpc } from '@/shared/api';
import { copyText } from '@/shared/lib';

export function CreateLinkDialog({
  workspaceId,
  open,
  onOpenChange,
}: {
  workspaceId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [title, setTitle] = useState('');
  const [guestsAllowed, setGuestsAllowed] = useState(true);
  const create = useMutation(
    orpc.callLinks.create.mutationOptions({
      onSuccess: (link) => {
        void copyText(callLinkUrl(link.code), 'Link created and copied');
        setTitle('');
        onOpenChange(false);
      },
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (title.trim()) create.mutate({ workspaceId, title, guestsAllowed });
          }}
        >
          <DialogHeader>
            <DialogTitle>New call link</DialogTitle>
            <DialogDescription>
              Share it in a calendar invite. The same link works for every meeting.
            </DialogDescription>
          </DialogHeader>
          <Input
            aria-label="Title"
            placeholder="Weekly sync, Customer demo…"
            maxLength={120}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <Label className="flex items-start gap-2 font-normal">
            <Checkbox
              checked={guestsAllowed}
              onCheckedChange={(checked) => setGuestsAllowed(checked)}
              className="mt-0.5"
            />
            <span className="grid gap-0.5">
              <span className="text-sm">Let guests ask to join</span>
              <span className="text-xs text-muted-foreground">
                People outside the workspace wait until a member lets them in.
              </span>
            </span>
          </Label>
          <DialogFooter>
            <Button type="submit" disabled={!title.trim() || create.isPending}>
              Create and copy link
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
