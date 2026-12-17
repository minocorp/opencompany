import { useState, type ReactNode } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { ConfirmDialog } from '@opencompany/ui/components/confirm-dialog';

/** A destructive text button that asks first. `onConfirm` returns the mutation's promise. */
export function ConfirmButton({
  label,
  title,
  description,
  confirm,
  onConfirm,
}: {
  label: ReactNode;
  title: string;
  description: string;
  confirm: string;
  onConfirm: () => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="ghost-destructive" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        description={description}
        confirm={confirm}
        onConfirm={onConfirm}
      />
    </>
  );
}
