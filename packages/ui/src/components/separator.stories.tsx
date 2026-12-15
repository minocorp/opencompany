import type { Meta, StoryObj } from '@storybook/react-vite';
import { Separator } from './separator.tsx';

const meta = {
  title: 'Primitives/Separator',
  component: Separator,
} satisfies Meta<typeof Separator>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Horizontal: Story = {
  render: () => (
    <div className="w-64 text-sm">
      <p className="font-medium">opencompany</p>
      <p className="text-muted-foreground">People and bots, one workspace.</p>
      <Separator className="my-3" />
      <p className="text-muted-foreground">Channels · Issues · Pages</p>
    </div>
  ),
};

export const Vertical: Story = {
  render: () => (
    <div className="flex h-5 items-center gap-3 text-sm">
      <span>Channels</span>
      <Separator orientation="vertical" />
      <span>Issues</span>
      <Separator orientation="vertical" />
      <span>Pages</span>
    </div>
  ),
};
