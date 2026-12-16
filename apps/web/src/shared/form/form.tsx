import { createFormHook, createFormHookContexts } from '@tanstack/react-form';
import type { ReactNode } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@opencompany/ui/components/field';
import { Input } from '@opencompany/ui/components/input';
import { Spinner } from '@opencompany/ui/components/spinner';
import { Textarea } from '@opencompany/ui/components/textarea';

const { fieldContext, formContext, useFieldContext, useFormContext } = createFormHookContexts();

type TextFieldProps = {
  label: string;
  description?: string;
  type?: 'text' | 'email' | 'password';
  autoComplete?: string;
  placeholder?: string;
  inputMode?: 'text' | 'numeric';
  multiline?: boolean;
};

function TextField({ label, description, multiline, ...input }: TextFieldProps) {
  const field = useFieldContext<string>();
  const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
  const props = {
    id: field.name,
    name: field.name,
    value: field.state.value,
    onBlur: field.handleBlur,
    'aria-invalid': invalid,
  };
  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor={field.name}>{label}</FieldLabel>
      {multiline ? (
        <Textarea {...props} onChange={(event) => field.handleChange(event.target.value)} />
      ) : (
        <Input {...props} {...input} onChange={(event) => field.handleChange(event.target.value)} />
      )}
      {description && <FieldDescription>{description}</FieldDescription>}
      {invalid && <FieldError errors={field.state.meta.errors} />}
    </Field>
  );
}

function Form({ className, children }: { className?: string; children: ReactNode }) {
  const form = useFormContext();
  return (
    <form
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      {children}
    </form>
  );
}

function SubmitButton({ children, className }: { children: ReactNode; className?: string }) {
  const form = useFormContext();
  return (
    <form.Subscribe selector={(state) => state.isSubmitting}>
      {(submitting) => (
        <Button type="submit" disabled={submitting} className={className}>
          {submitting && <Spinner />}
          {children}
        </Button>
      )}
    </form.Subscribe>
  );
}

export const { useAppForm } = createFormHook({
  fieldContext,
  formContext,
  fieldComponents: { TextField },
  formComponents: { Form, SubmitButton },
});
