import { z } from 'zod';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@opencompany/ui/components/dialog';
import { Name, useAppForm } from '@/shared/form';

const Schema = z.object({
  name: Name('Enter a name'),
  description: z.string().trim().max(500),
});

export function NameDialog({
  open,
  onOpenChange,
  title,
  description,
  submit,
  withDescription = false,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  submit: string;
  withDescription?: boolean;
  onSubmit: (value: z.infer<typeof Schema>) => Promise<void>;
}) {
  const form = useAppForm({
    defaultValues: { name: '', description: '' },
    validators: { onSubmit: Schema },
    onSubmit: async ({ value, formApi }) => {
      await onSubmit(value);
      formApi.reset();
    },
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form.AppForm>
          <form.Form className="grid gap-4">
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription>{description}</DialogDescription>
            </DialogHeader>
            <form.AppField name="name">{(field) => <field.TextField label="Name" />}</form.AppField>
            {withDescription && (
              <form.AppField name="description">
                {(field) => <field.TextField label="Description" multiline />}
              </form.AppField>
            )}
            <DialogFooter>
              <form.SubmitButton>{submit}</form.SubmitButton>
            </DialogFooter>
          </form.Form>
        </form.AppForm>
      </DialogContent>
    </Dialog>
  );
}
