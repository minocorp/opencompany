import { toast } from 'sonner';
import { z } from 'zod';
import {
  isManager,
  useUpdateWorkspace,
  WorkspaceLogo,
  WorkspaceName,
  WorkspaceSlug,
  type Workspace,
} from '@/entities/workspace';
import { useAppForm } from '@/shared/form';
import { PhotoField } from '@/shared/ui';
import { SettingsSection } from './section.tsx';

const Schema = z.object({ name: WorkspaceName, slug: WorkspaceSlug });

export function GeneralSection({ workspace }: { workspace: Workspace }) {
  const manager = isManager(workspace);
  const { update, setLogo, removeLogo } = useUpdateWorkspace();
  const form = useAppForm({
    defaultValues: { name: workspace.name, slug: workspace.slug },
    validators: { onSubmit: Schema },
    onSubmit: async ({ value, formApi }) => {
      const changes = {
        ...(value.name !== workspace.name && { name: value.name }),
        ...(value.slug !== workspace.slug && { slug: value.slug }),
      };
      if (Object.keys(changes).length === 0) return;
      try {
        await update.mutateAsync({ workspaceId: workspace.id, ...changes });
      } catch {
        return;
      }
      formApi.reset(value);
      toast.success('Workspace updated');
    },
  });

  const logo = <WorkspaceLogo workspace={workspace} className="size-16" />;

  return (
    <SettingsSection title="Identity" description="How the workspace appears to everyone in it.">
      <div className="grid gap-6 p-4">
        {manager ? (
          <PhotoField
            preview={logo}
            hasPhoto={Boolean(workspace.logoId)}
            busy={setLogo.isPending || removeLogo.isPending}
            onUpload={(file) => setLogo.mutate({ workspaceId: workspace.id, file })}
            onRemove={() => removeLogo.mutate({ workspaceId: workspace.id })}
          />
        ) : (
          <div className="flex items-center gap-4">
            {logo}
            <div>
              <p className="font-medium">{workspace.name}</p>
              <p className="text-sm text-muted-foreground">
                {location.host}/{workspace.slug}
              </p>
            </div>
          </div>
        )}
        {manager && (
          <form.AppForm>
            <form.Form className="grid gap-4">
              <form.AppField name="name">
                {(field) => <field.TextField label="Name" />}
              </form.AppField>
              <form.AppField name="slug">
                {(field) => (
                  <field.TextField
                    label="URL"
                    description={
                      field.state.value === workspace.slug
                        ? `${location.origin}/${workspace.slug}`
                        : `${location.origin}/${field.state.value} · Old links will stop working.`
                    }
                  />
                )}
              </form.AppField>
              <form.SubmitButton className="w-fit">Save</form.SubmitButton>
            </form.Form>
          </form.AppForm>
        )}
      </div>
    </SettingsSection>
  );
}
