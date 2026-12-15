import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
import { Field, FieldLabel } from '@opencompany/ui/components/field';
import { categoriesQuery, CategoryPicker, type Channel } from '@/entities/channel';
import { errorMessage, orpc } from '@/shared/api';
import { useAppForm } from '@/shared/form';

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
        toast.error(errorMessage(error));
      }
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
              <Field>
                <FieldLabel>Visibility</FieldLabel>
                <div className="grid grid-cols-2 gap-2">
                  {(['public', 'private'] as const).map((kind) => (
                    <Button
                      key={kind}
                      type="button"
                      variant={field.state.value === kind ? 'default' : 'secondary'}
                      aria-pressed={field.state.value === kind}
                      onClick={() => field.handleChange(kind)}
                    >
                      {kind === 'public' ? 'Public' : 'Private'}
                    </Button>
                  ))}
                </div>
              </Field>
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
            <form.AppForm>
              <form.SubmitButton>Create</form.SubmitButton>
            </form.AppForm>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
