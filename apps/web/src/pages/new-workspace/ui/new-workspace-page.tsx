import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@opencompany/ui/components/card';
import { workspacesQuery } from '@/entities/workspace';
import { errorMessage, orpc } from '@/shared/api';
import { useAppForm } from '@/shared/form';

const Schema = z.object({
  name: z.string().trim().min(1, 'Name your workspace').max(100),
  slug: z
    .string()
    .min(2, 'Use at least 2 characters')
    .max(48)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single hyphens'),
});

const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-+|-+$/g, '')
    .slice(0, 48);

export function NewWorkspacePage() {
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
        toast.error(errorMessage(error));
      }
    },
  });

  return (
    <main className="flex min-h-svh items-center justify-center bg-muted/40 p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">Create a workspace</CardTitle>
          <CardDescription>A home for your team, its bots and its conversations.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
          >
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
            <form.AppForm>
              <form.SubmitButton className="w-full">Create workspace</form.SubmitButton>
            </form.AppForm>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
