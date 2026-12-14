import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { z } from 'zod';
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
import { WebhooksSection } from './webhooks-section.tsx';

const Schema = z.object({
  name: z
    .string()
    .regex(/^[a-z0-9][a-z0-9_-]{0,79}$/, 'Use lowercase letters, numbers, hyphens or underscores'),
  topic: z.string().max(250),
  categoryId: z.uuid().nullable(),
});

export function ChannelSettingsDialog({
  channel,
  canRename,
  canMove,
  open,
  onOpenChange,
}: {
  channel: Channel;
  canRename: boolean;
  canMove: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const update = useMutation(
    orpc.channels.update.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.channels.key() }),
    }),
  );
  const move = useMutation(orpc.channels.move.mutationOptions());
  const { data: categories = [] } = useQuery({
    ...categoriesQuery(channel.workspaceId),
    enabled: open && canMove,
  });
  const form = useAppForm({
    defaultValues: {
      name: channel.name ?? '',
      topic: channel.topic,
      categoryId: channel.categoryId,
    } as z.infer<typeof Schema>,
    validators: { onSubmit: Schema },
    onSubmit: async ({ value }) => {
      try {
        await update.mutateAsync({
          channelId: channel.id,
          topic: value.topic,
          ...(canRename && value.name !== channel.name && { name: value.name }),
        });
        if (canMove && value.categoryId !== channel.categoryId)
          await move.mutateAsync({ channelId: channel.id, categoryId: value.categoryId });
        onOpenChange(false);
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <DialogHeader>
            <DialogTitle>Channel settings</DialogTitle>
            <DialogDescription>Everyone in #{channel.name} sees these changes.</DialogDescription>
          </DialogHeader>
          {canRename && (
            <form.AppField
              name="name"
              listeners={{
                onChange: ({ value, fieldApi }) => {
                  const normalized = value.toLowerCase().replaceAll(/\s+/g, '-');
                  if (normalized !== value) fieldApi.setValue(normalized);
                },
              }}
            >
              {(field) => <field.TextField label="Name" autoComplete="off" />}
            </form.AppField>
          )}
          <form.AppField name="topic">
            {(field) => (
              <field.TextField label="Topic" description="Shown next to the channel name." />
            )}
          </form.AppField>
          {canMove && categories.length > 0 && (
            <form.Field name="categoryId">
              {(field) => (
                <Field>
                  <FieldLabel>Category</FieldLabel>
                  <CategoryPicker
                    workspaceId={channel.workspaceId}
                    value={field.state.value}
                    onChange={field.handleChange}
                  />
                </Field>
              )}
            </form.Field>
          )}
          {canRename && <WebhooksSection channelId={channel.id} />}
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
