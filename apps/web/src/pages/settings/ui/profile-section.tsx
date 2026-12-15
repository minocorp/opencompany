import { toast } from 'sonner';
import { z } from 'zod';
import { avatarUrl, UserAvatar } from '@/entities/member';
import { useProfile, type Viewer } from '@/entities/session';
import { useAppForm } from '@/shared/form';
import { PhotoField } from '@/shared/ui';
import { TimeZoneRows } from './time-zone-rows.tsx';
import { Section, SettingRow } from './section.tsx';

const Schema = z.object({ name: z.string().trim().min(1, 'Enter your name').max(80) });

export function ProfileSection({ viewer }: { viewer: Viewer }) {
  const profile = useProfile();
  const form = useAppForm({
    defaultValues: { name: viewer.name },
    validators: { onSubmit: Schema },
    onSubmit: async ({ value, formApi }) => {
      if (value.name.trim() === viewer.name) return;
      await profile.update.mutateAsync({ name: value.name });
      formApi.reset(value);
      toast.success('Profile updated');
    },
  });

  return (
    <>
      <Section title="Public profile" description="How people and bots see you in every workspace.">
        <div className="grid gap-6 p-4">
          <PhotoField
            preview={
              <UserAvatar
                name={viewer.name}
                seed={viewer.id}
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
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
          >
            <form.AppField name="name">
              {(field) => <field.TextField label="Name" autoComplete="name" />}
            </form.AppField>
            <div>
              <form.AppForm>
                <form.SubmitButton>Save</form.SubmitButton>
              </form.AppForm>
            </div>
          </form>
        </div>
      </Section>
      <Section title="Details" description="How you sign in and when people can reach you.">
        <SettingRow label="Email" description="You sign in with this address.">
          <span className="text-sm text-muted-foreground">{viewer.email}</span>
        </SettingRow>
        <TimeZoneRows viewer={viewer} />
      </Section>
    </>
  );
}
