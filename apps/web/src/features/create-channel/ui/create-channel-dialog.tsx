import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@opencompany/ui/components/dialog';
import { Field, FieldLabel, FieldLegend, FieldSet } from '@opencompany/ui/components/field';
import { ToggleGroup, ToggleGroupItem } from '@opencompany/ui/components/toggle-group';
import { categoriesQuery, CategoryPicker, type Channel } from '@/entities/channel';
import { orpc, toastError } from '@/shared/api';
import { useAppForm } from '@/shared/form';

const kinds = ['public', 'private'] as const;

const Schema = z.object({
  name: z
    .string()
    .regex(/^[a-z0-9][a-z0-9_-]{0,79}$/, 'Use lowercase letters, numbers, hyphens or underscores'),
  topic: z.string().max(250),
  kind: z.enum(['public', 'private']),
  categoryId: z.uuid().nullable(),
});

export function CreateChannelDialog({
  workspaceId,
  categoryId = null,
  open,
  onOpenChange,
  onCreated,
}: {
  workspaceId: string;
  categoryId?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (channel: Channel) => void;
}) {
  const queryClient = useQueryClient();
  const create = useMutation(orpc.channels.create.mutationOptions());
  const { data: categories = [] } = useQuery({ ...categoriesQuery(workspaceId), enabled: open });
  const form = useAppForm({
    defaultValues: { name: '', topic: '', kind: 'public', categoryId } as z.infer<typeof Schema>,
    validators: { onSubmit: Schema },
    onSubmit: async ({ value, formApi }) => {
      try {
        const channel = await create.mutateAsync({ workspaceId, ...value });
        await queryClient.invalidateQueries({ queryKey: orpc.channels.key() });
        formApi.reset();
        onOpenChange(false);
        onCreated(channel);
      } catch (error) {
        toastError(error);
      }
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form.AppForm>
          <form.Form className="grid gap-4">
            <DialogHeader>
              <DialogTitle>Create a channel</DialogTitle>
              <DialogDescription>
                Channels are where conversations about a topic happen.
              </DialogDescription>
            </DialogHeader>
            <form.AppField
              name="name"
              listeners={{
                onChange: ({ value, fieldApi }) => {
                  const normalized = value.toLowerCase().replaceAll(/\s+/g, '-');
                  if (normalized !== value) fieldApi.setValue(normalized);
                },
              }}
            >
              {(field) => <field.TextField label="Name" placeholder="design-review" />}
            </form.AppField>
            <form.AppField name="topic">
              {(field) => <field.TextField label="Topic" placeholder="Optional" />}
            </form.AppField>
            <form.Field name="kind">
              {(field) => (
                <FieldSet>
                  <FieldLegend variant="label">Visibility</FieldLegend>
                  <ToggleGroup
                    value={[field.state.value]}
                    onValueChange={(next) => {
                      const kind = kinds.find((candidate) => candidate === next[0]);
                      if (kind) field.handleChange(kind);
                    }}
                  >
                    <ToggleGroupItem value="public">Public</ToggleGroupItem>
                    <ToggleGroupItem value="private">Private</ToggleGroupItem>
                  </ToggleGroup>
                </FieldSet>
              )}
            </form.Field>
            {categories.length > 0 && (
              <form.Field name="categoryId">
                {(field) => (
                  <Field>
                    <FieldLabel>Category</FieldLabel>
                    <CategoryPicker
                      workspaceId={workspaceId}
                      value={field.state.value}
                      onChange={field.handleChange}
                    />
                  </Field>
                )}
              </form.Field>
            )}
            <DialogFooter>
              <form.SubmitButton>Create</form.SubmitButton>
            </DialogFooter>
          </form.Form>
        </form.AppForm>
      </DialogContent>
    </Dialog>
  );
}
