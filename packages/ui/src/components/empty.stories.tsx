import type { Meta, StoryObj } from '@storybook/react-vite';
import { InboxIcon } from 'lucide-react';
import { Button } from './button.tsx';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from './empty.tsx';

const meta = {
  title: 'Components/Empty',
  component: Empty,
  render: (args) => (
    <Empty {...args} className="w-96 border border-dashed">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <InboxIcon />
        </EmptyMedia>
        <EmptyTitle>No issues yet</EmptyTitle>
        <EmptyDescription>Issues assigned to you show up here.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button size="sm">New issue</Button>
      </EmptyContent>
    </Empty>
  ),
} satisfies Meta<typeof Empty>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
