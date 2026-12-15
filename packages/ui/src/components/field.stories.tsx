import type { Meta, StoryObj } from '@storybook/react-vite';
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
} from './field.tsx';
import { Input } from './input.tsx';
import { Switch } from './switch.tsx';
import { Textarea } from './textarea.tsx';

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
          <FieldLabel htmlFor="field-name">Display name</FieldLabel>
          <Input id="field-name" defaultValue="Ada" />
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
        <FieldSeparator />
        <Field orientation="horizontal">
          <FieldContent>
            <FieldLabel htmlFor="field-mentions">Notify on mentions</FieldLabel>
            <FieldDescription>Push and email.</FieldDescription>
          </FieldContent>
          <Switch id="field-mentions" defaultChecked />
        </Field>
        <Field orientation="horizontal">
          <Checkbox id="field-digest" />
          <FieldLabel htmlFor="field-digest">Send a weekly digest</FieldLabel>
        </Field>
      </FieldGroup>
    </FieldSet>
  ),
};
