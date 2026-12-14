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
import type { Team } from '@/entities/issue';
import { errorMessage, orpc } from '@/shared/api';
import { useAppForm } from '@/shared/form';

const Schema = z.object({
  name: z.string().trim().min(1, 'Name the team').max(60),
  key: z
    .string()
    .regex(/^[A-Z][A-Z0-9]{0,4}$/, 'Use 1 to 5 letters or digits, starting with a letter'),
});

const suggestKey = (name: string) =>
  name
    .toUpperCase()
    .replaceAll(/[^A-Z]/g, '')
    .slice(0, 3);

export function CreateTeamDialog({
  workspaceId,
  open,
  onOpenChange,
  onCreated,
}: {
  workspaceId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (team: Team) => void;
}) {
  const queryClient = useQueryClient();
  const create = useMutation(orpc.teams.create.mutationOptions());
  const form = useAppForm({
    defaultValues: { name: '', key: '' },
    validators: { onSubmit: Schema },
    onSubmit: async ({ value, formApi }) => {
      try {
        const team = await create.mutateAsync({ workspaceId, ...value });
        await queryClient.invalidateQueries({ queryKey: orpc.teams.key() });
        formApi.reset();
        onOpenChange(false);
        onCreated(team);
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
            <DialogTitle>Create a team</DialogTitle>
            <DialogDescription>
              Each team tracks its own issues, numbered with the team key like ENG-12.
            </DialogDescription>
          </DialogHeader>
          <form.AppField
            name="name"
            listeners={{
              onChange: ({ value, fieldApi }) => {
                const key = fieldApi.form.getFieldValue('key');
                const previous = suggestKey(value.slice(0, -1));
                if (!key || key === previous) fieldApi.form.setFieldValue('key', suggestKey(value));
              },
            }}
          >
            {(field) => <field.TextField label="Name" placeholder="Engineering" />}
          </form.AppField>
          <form.AppField
            name="key"
            listeners={{
              onChange: ({ value, fieldApi }) => {
                const normalized = value.toUpperCase().replaceAll(/[^A-Z0-9]/g, '');
                if (normalized !== value) fieldApi.setValue(normalized);
              },
            }}
          >
            {(field) => (
              <field.TextField
                label="Key"
                placeholder="ENG"
                description="Prefixes every issue identifier in this team."
              />
            )}
          </form.AppField>
          <DialogFooter>
            <form.AppForm>
              <form.SubmitButton>Create team</form.SubmitButton>
            </form.AppForm>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
