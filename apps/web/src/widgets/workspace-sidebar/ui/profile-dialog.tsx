import { z } from 'zod';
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
import { PhotoField } from '@/shared/ui';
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
  const form = useAppForm({
    defaultValues: { name: viewer.name },
    validators: { onSubmit: Schema },
    onSubmit: async ({ value }) => {
      await profile.update.mutateAsync({ name: value.name });
      onOpenChange(false);
    },
  });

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
            <DialogDescription>How people and bots see you in every workspace.</DialogDescription>
          </DialogHeader>
          <PhotoField
            preview={
              <UserAvatar
                name={viewer.name}
                kind={viewer.kind}
                src={avatarUrl(viewer.id, viewer.avatarId)}
                className="size-16 text-base"
              />
            }
            hasPhoto={Boolean(viewer.avatarId)}
            busy={profile.setAvatar.isPending || profile.removeAvatar.isPending}
            onUpload={(file) => profile.setAvatar.mutate({ file })}
            onRemove={() => profile.removeAvatar.mutate()}
          />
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
