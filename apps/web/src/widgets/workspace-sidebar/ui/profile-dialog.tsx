import { useRef } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@opencompany/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@opencompany/ui/components/dialog';
import { avatarUrl, UserAvatar } from '@/entities/member';
import type { Viewer } from '@/entities/session';
import { useAppForm } from '@/shared/form';
import { squareAvatar } from '../lib/avatar-image.ts';
import { useProfile } from '../model/profile.ts';

const Schema = z.object({ name: z.string().trim().min(1, 'Enter your name').max(80) });

export function ProfileDialog({
  viewer,
  open,
  onOpenChange,
}: {
  viewer: Viewer;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const profile = useProfile();
  const picker = useRef<HTMLInputElement>(null);
  const form = useAppForm({
    defaultValues: { name: viewer.name },
    validators: { onSubmit: Schema },
    onSubmit: async ({ value }) => {
      await profile.update.mutateAsync({ name: value.name });
      onOpenChange(false);
    },
  });

  async function upload(file: File | undefined) {
    if (!file) return;
    try {
      profile.setAvatar.mutate({ file: await squareAvatar(file) });
    } catch {
      toast.error('Could not read that image');
    }
  }

  const changingAvatar = profile.setAvatar.isPending || profile.removeAvatar.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <DialogHeader>
            <DialogTitle>Edit profile</DialogTitle>
            <DialogDescription>How people and agents see you in every workspace.</DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-4">
            <UserAvatar
              name={viewer.name}
              kind={viewer.kind}
              src={avatarUrl(viewer.id, viewer.avatarId)}
              className="size-16 text-base"
            />
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={changingAvatar}
                onClick={() => picker.current?.click()}
              >
                Upload photo
              </Button>
              {viewer.avatarId && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={changingAvatar}
                  onClick={() => profile.removeAvatar.mutate()}
                >
                  Remove
                </Button>
              )}
            </div>
            <input
              ref={picker}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(event) => {
                void upload(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
          </div>
          <form.AppField name="name">
            {(field) => <field.TextField label="Name" autoComplete="name" />}
          </form.AppField>
          <DialogFooter>
            <form.AppForm>
              <form.SubmitButton>Save</form.SubmitButton>
            </form.AppForm>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
