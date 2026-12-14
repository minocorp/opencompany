import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  WorkspaceLogo,
  WorkspaceName,
  WorkspaceSlug,
  workspacesQuery,
  type Workspace,
} from '@/entities/workspace';
import { errorMessage, orpc } from '@/shared/api';
import { useAppForm } from '@/shared/form';
import { PhotoField } from '@/shared/ui';
import { Section } from './section.tsx';

const Schema = z.object({ name: WorkspaceName, slug: WorkspaceSlug });

export function GeneralSection({ workspace }: { workspace: Workspace }) {
  const queryClient = useQueryClient();
  const manager = workspace.role !== 'member';
  const options = {
    onSuccess: (updated: Workspace) =>
      queryClient.setQueryData(workspacesQuery().queryKey, (current) =>
        current?.map((item) => (item.id === updated.id ? updated : item)),
      ),
    onError: (error: unknown) => toast.error(errorMessage(error)),
  };
  const update = useMutation(orpc.workspaces.update.mutationOptions(options));
  const setLogo = useMutation(orpc.workspaces.setLogo.mutationOptions(options));
  const removeLogo = useMutation(orpc.workspaces.removeLogo.mutationOptions(options));
  const form = useAppForm({
    defaultValues: { name: workspace.name, slug: workspace.slug },
    validators: { onSubmit: Schema },
    onSubmit: async ({ value, formApi }) => {
      const changes = {
        ...(value.name !== workspace.name && { name: value.name }),
        ...(value.slug !== workspace.slug && { slug: value.slug }),
      };
      if (Object.keys(changes).length === 0) return;
      await update.mutateAsync({ workspaceId: workspace.id, ...changes });
      formApi.reset(value);
      toast.success('Workspace updated');
    },
  });

  const logo = <WorkspaceLogo workspace={workspace} className="size-16 text-2xl" />;

  return (
    <Section title="Workspace" description="How the workspace appears to everyone in it.">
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
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
          >
            <form.AppField name="name">{(field) => <field.TextField label="Name" />}</form.AppField>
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
            <form.AppForm>
              <form.SubmitButton className="w-fit">Save</form.SubmitButton>
            </form.AppForm>
          </form>
        )}
      </div>
    </Section>
  );
}
