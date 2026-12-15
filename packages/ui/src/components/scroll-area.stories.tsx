import type { Meta, StoryObj } from '@storybook/react-vite';
import { ScrollArea } from './scroll-area.tsx';
import { Separator } from './separator.tsx';

const channels = Array.from({ length: 30 }, (_, index) => `channel-${index + 1}`);

const meta = {
  title: 'Primitives/ScrollArea',
  component: ScrollArea,
  render: (args) => (
    <ScrollArea {...args} className="h-64 w-56 rounded-md border">
      <div className="p-3 text-sm">
        <p className="mb-2 font-medium">Channels</p>
        {channels.map((channel) => (
          <div key={channel}>
            <p className="py-1.5"># {channel}</p>
            <Separator />
          </div>
        ))}
      </div>
    </ScrollArea>
  ),
} satisfies Meta<typeof ScrollArea>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
