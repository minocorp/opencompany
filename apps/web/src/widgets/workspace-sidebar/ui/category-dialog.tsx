import { useMutation, useQueryClient } from '@tanstack/react-query';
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
import type { Category } from '@/entities/channel';
import { errorMessage, orpc } from '@/shared/api';
import { useAppForm } from '@/shared/form';

const Schema = z.object({ name: z.string().trim().min(1, 'Name the category').max(50) });

export function CategoryDialog({
  workspaceId,
  category,
  open,
  onOpenChange,
}: {
  workspaceId: string;
  category: Category | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const create = useMutation(orpc.categories.create.mutationOptions());
  const rename = useMutation(orpc.categories.update.mutationOptions());
  const form = useAppForm({
    defaultValues: { name: category?.name ?? '' },
    validators: { onSubmit: Schema },
    onSubmit: async ({ value, formApi }) => {
      try {
        if (category) await rename.mutateAsync({ categoryId: category.id, name: value.name });
        else await create.mutateAsync({ workspaceId, name: value.name });
        await queryClient.invalidateQueries({ queryKey: orpc.categories.key() });
        formApi.reset();
        onOpenChange(false);
      } catch (error) {
        toast.error(errorMessage(error));
      }
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{category ? 'Rename category' : 'Create a category'}</DialogTitle>
            <DialogDescription>
              Categories group channels in the sidebar for everyone in the workspace.
            </DialogDescription>
          </DialogHeader>
          <form.AppField name="name">
            {(field) => <field.TextField label="Name" placeholder="Engineering" />}
          </form.AppField>
          <DialogFooter>
            <form.AppForm>
              <form.SubmitButton>{category ? 'Save' : 'Create'}</form.SubmitButton>
            </form.AppForm>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
