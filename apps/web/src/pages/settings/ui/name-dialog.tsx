import { z } from 'zod';
import { Button } from '@opencompany/ui/components/button';
import {
  Dialog,
  DialogClose,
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

type Value = z.infer<typeof Schema>;

type NameFormProps = {
  title: string;
  description: string;
  submit: string;
  withDescription: boolean;
  onSubmit: (value: Value) => Promise<unknown>;
  onDone: () => void;
};

/**
 * Asks for a name. `onSubmit` returns the mutation's promise: the dialog closes when it
 * succeeds, and stays open with what was typed when it fails. The form is mounted only while
 * the dialog is open, so it always opens empty.
 */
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
  onSubmit: (value: Value) => Promise<unknown>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <NameForm
          title={title}
          description={description}
          submit={submit}
          withDescription={withDescription}
          onSubmit={onSubmit}
          onDone={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function NameForm({
  title,
  description,
  submit,
  withDescription,
  onSubmit,
  onDone,
}: NameFormProps) {
  const form = useAppForm({
    defaultValues: { name: '', description: '' },
    validators: { onSubmit: Schema },
    onSubmit: async ({ value }) => {
      try {
        await onSubmit(value);
      } catch {
        return;
      }
      onDone();
    },
  });
  return (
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
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <form.SubmitButton>{submit}</form.SubmitButton>
        </DialogFooter>
      </form.Form>
    </form.AppForm>
  );
}
