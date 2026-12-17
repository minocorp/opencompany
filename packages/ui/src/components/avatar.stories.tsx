import type { Meta, StoryObj } from '@storybook/react-vite';
import { BotIcon } from 'lucide-react';
import { Avatar, AvatarBadge, AvatarFallback, AvatarGroup, AvatarGroupCount } from './avatar.tsx';

const sizes = ['xs', 'sm', 'default', 'lg', 'xl', '2xl'] as const;

const meta = {
  title: 'Primitives/Avatar',
  component: Avatar,
} satisfies Meta<typeof Avatar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const People: Story = {
  render: () => (
    <div className="flex items-end gap-3">
      {sizes.map((size) => (
        <Avatar key={size} size={size}>
          <AvatarFallback seed={size} />
        </Avatar>
      ))}
    </div>
  ),
};

export const Bot: Story = {
  render: () => (
    <div className="flex items-end gap-3">
      {sizes.map((size) => (
        <Avatar key={size} size={size} shape="square">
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
      {(['sm', 'default', 'lg'] as const).map((size) => (
        <Avatar key={size} size={size}>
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
      {['ada', 'grace', 'alan'].map((seed) => (
        <Avatar key={seed} size="sm">
          <AvatarFallback seed={seed} />
        </Avatar>
      ))}
      <AvatarGroupCount>+4</AvatarGroupCount>
    </AvatarGroup>
  ),
};
