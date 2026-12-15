import type { Meta, StoryObj } from '@storybook/react-vite';
import { CircleAlertIcon } from 'lucide-react';
import { Badge } from './badge.tsx';

const variants = [
  'default',
  'secondary',
  'outline',
  'success',
  'warning',
  'info',
  'destructive',
] as const;

const meta = {
  title: 'Primitives/Badge',
  component: Badge,
  args: { children: 'Badge' },
  argTypes: { variant: { control: 'select', options: variants } },
} satisfies Meta<typeof Badge>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Variants: Story = {
  render: (args) => (
    <div className="flex flex-wrap gap-2">
      {variants.map((variant) => (
        <Badge key={variant} {...args} variant={variant}>
          {variant}
        </Badge>
      ))}
    </div>
  ),
};

export const WithIcon: Story = {
  args: {
    variant: 'warning',
    children: (
      <>
        <CircleAlertIcon data-icon="inline-start" />
        Recording
      </>
    ),
  },
};

export const Dark: Story = {
  ...Variants,
  globals: { theme: 'dark' },
};
