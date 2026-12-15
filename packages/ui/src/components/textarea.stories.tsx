import type { Meta, StoryObj } from '@storybook/react-vite';
import { Textarea } from './textarea.tsx';

const meta = {
  title: 'Primitives/Textarea',
  component: Textarea,
  args: { 'aria-label': 'Message', placeholder: 'Write a message…', className: 'w-80' },
} satisfies Meta<typeof Textarea>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Invalid: Story = { args: { 'aria-invalid': true, defaultValue: 'Too short' } };

export const Disabled: Story = { args: { disabled: true } };
