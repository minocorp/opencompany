import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { z } from 'zod';
import { slugify, WorkspaceName, WorkspaceSlug, workspacesQuery } from '@/entities/workspace';
import { orpc, toastError } from '@/shared/api';
import { useAppForm } from '@/shared/form';
import { useDocumentTitle } from '@/shared/lib';
import { AuthLayout } from '@/shared/ui';

const Schema = z.object({ name: WorkspaceName, slug: WorkspaceSlug });

export function NewWorkspacePage() {
  useDocumentTitle('Create a workspace');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const create = useMutation(orpc.workspaces.create.mutationOptions());
  const form = useAppForm({
    defaultValues: { name: '', slug: '' },
    validators: { onSubmit: Schema },
    onSubmit: async ({ value }) => {
      try {
        const workspace = await create.mutateAsync(value);
        await queryClient.invalidateQueries({ queryKey: workspacesQuery().queryKey });
        await navigate({ to: '/$workspace', params: { workspace: workspace.slug } });
      } catch (error) {
        toastError(error);
      }
    },
  });

  return (
    <AuthLayout
      title="Create a workspace"
      description="A home for your team, its bots and its conversations."
    >
      <form.AppForm>
        <form.Form className="grid gap-4">
          <form.AppField
            name="name"
            listeners={{
              onChange: ({ value }) => {
                if (!form.getFieldMeta('slug')?.isDirty)
                  form.setFieldValue('slug', slugify(value), { dontUpdateMeta: true });
              },
            }}
          >
            {(field) => <field.TextField label="Name" placeholder="Acme" />}
          </form.AppField>
          <form.AppField name="slug">
            {(field) => (
              <field.TextField
                label="URL"
                description={`${location.origin}/${field.state.value || 'acme'}`}
              />
            )}
          </form.AppField>
          <form.SubmitButton className="w-full">Create workspace</form.SubmitButton>
        </form.Form>
      </form.AppForm>
    </AuthLayout>
  );
}
