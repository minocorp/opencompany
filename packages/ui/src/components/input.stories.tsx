import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent } from 'storybook/test';
import { Input } from './input.tsx';

const meta = {
  title: 'Primitives/Input',
  component: Input,
  args: { 'aria-label': 'Name', placeholder: 'Name', className: 'w-64' },
} satisfies Meta<typeof Input>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    const input = canvas.getByRole('textbox', { name: 'Name' });
    await userEvent.type(input, 'Ada');
    await expect(input).toHaveValue('Ada');
  },
};

export const States: Story = {
  render: (args) => (
    <div className="grid w-64 gap-3">
      <Input {...args} aria-label="Default" />
      <Input {...args} aria-label="Filled" defaultValue="Ada Lovelace" />
      <Input {...args} aria-label="Invalid" aria-invalid defaultValue="not an email" />
      <Input {...args} aria-label="Disabled" disabled />
      <Input {...args} aria-label="File" type="file" />
    </div>
  ),
};
