import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from './button.tsx';
import { Checkbox } from './checkbox.tsx';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  useFieldId,
} from './field.tsx';
import { Input } from './input.tsx';
import { Switch } from './switch.tsx';
import { Textarea } from './textarea.tsx';

function PickerField() {
  return (
    <Field>
      <FieldLabel>Category</FieldLabel>
      <PickerButton />
    </Field>
  );
}

function PickerButton() {
  const id = useFieldId();
  return (
    <Button id={id} variant="field">
      General
    </Button>
  );
}

const meta = {
  title: 'Components/Field',
  component: Field,
} satisfies Meta<typeof Field>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Form: Story = {
  render: () => (
    <FieldSet className="w-96">
      <FieldLegend>Profile</FieldLegend>
      <FieldDescription>How others see you in the workspace.</FieldDescription>
      <FieldGroup>
        <Field>
          <FieldLabel>Display name</FieldLabel>
          <Input defaultValue="Ada" />
        </Field>
        <Field data-invalid>
          <FieldLabel htmlFor="field-handle">Handle</FieldLabel>
          <Input id="field-handle" aria-invalid defaultValue="ada lovelace" />
          <FieldError>Use letters, numbers and dashes only.</FieldError>
        </Field>
        <Field>
          <FieldLabel htmlFor="field-bio">About</FieldLabel>
          <Textarea id="field-bio" placeholder="What you work on" />
          <FieldDescription>Shown on your profile card.</FieldDescription>
        </Field>
        <PickerField />
        <FieldSeparator />
        <Field orientation="horizontal">
          <FieldContent>
            <FieldLabel htmlFor="field-mentions">Notify on mentions</FieldLabel>
            <FieldDescription>Push and email.</FieldDescription>
          </FieldContent>
          <Switch id="field-mentions" defaultChecked />
        </Field>
        <Field orientation="horizontal">
          <Checkbox />
          <FieldLabel>Send a weekly digest</FieldLabel>
        </Field>
      </FieldGroup>
    </FieldSet>
  ),
};
