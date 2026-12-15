import type { Meta, StoryObj } from '@storybook/react-vite';
import { BotIcon } from 'lucide-react';
import { Avatar, AvatarBadge, AvatarFallback, AvatarGroup } from './avatar.tsx';

const people = ['ada', 'grace', 'alan', 'linus'];

const meta = {
  title: 'Primitives/Avatar',
  component: Avatar,
} satisfies Meta<typeof Avatar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const People: Story = {
  render: () => (
    <div className="flex items-end gap-3">
      {(
        [
          ['size-4', 'ada'],
          ['size-5', 'grace'],
          ['size-6', 'alan'],
          ['size-8', 'linus'],
          ['size-10', 'margaret'],
          ['size-16', 'barbara'],
        ] as const
      ).map(([size, seed]) => (
        <Avatar key={size} className={size}>
          <AvatarFallback seed={seed} />
        </Avatar>
      ))}
    </div>
  ),
};

export const Bot: Story = {
  render: () => (
    <div className="flex items-end gap-3">
      {['size-5', 'size-8', 'size-10'].map((size) => (
        <Avatar key={size} className={`${size} rounded-[28%]`}>
          <AvatarFallback className="text-foreground/70">
            <BotIcon />
          </AvatarFallback>
        </Avatar>
      ))}
    </div>
  ),
};

export const Online: Story = {
  render: () => (
    <div className="flex items-end gap-3">
      {['size-6', 'size-8', 'size-10'].map((size) => (
        <Avatar key={size} className={size}>
          <AvatarFallback seed="ada" />
          <AvatarBadge role="img" aria-label="Online" className="bg-status-done" />
        </Avatar>
      ))}
    </div>
  ),
};

export const Group: Story = {
  render: () => (
    <AvatarGroup>
      {people.map((seed) => (
        <Avatar key={seed} size="sm">
          <AvatarFallback seed={seed} />
        </Avatar>
      ))}
    </AvatarGroup>
  ),
};
