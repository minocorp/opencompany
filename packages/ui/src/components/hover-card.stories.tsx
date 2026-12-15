import type { Meta, StoryObj } from '@storybook/react-vite';
import { Avatar, AvatarFallback } from './avatar.tsx';
import { HoverCard, HoverCardContent, HoverCardTrigger } from './hover-card.tsx';

const meta = {
  title: 'Primitives/HoverCard',
  component: HoverCard,
  args: { defaultOpen: true },
  render: (args) => (
    <HoverCard {...args}>
      <HoverCardTrigger href="#" className="text-sm font-medium underline underline-offset-4">
        @ada
      </HoverCardTrigger>
      <HoverCardContent className="flex w-64 gap-3">
        <Avatar size="lg">
          <AvatarFallback>AL</AvatarFallback>
        </Avatar>
        <div className="grid gap-0.5 text-sm">
          <p className="font-medium">Ada Lovelace</p>
          <p className="text-muted-foreground">Engineering · Seoul</p>
        </div>
      </HoverCardContent>
    </HoverCard>
  ),
} satisfies Meta<typeof HoverCard>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
