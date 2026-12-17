import type { Meta, StoryObj } from '@storybook/react-vite';
import { BotIcon } from 'lucide-react';
import { Avatar, AvatarFallback } from './avatar.tsx';
import { Badge } from './badge.tsx';
import { Button } from './button.tsx';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from './item.tsx';

const meta = {
  title: 'Components/Item',
  component: Item,
} satisfies Meta<typeof Item>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Variants: Story = {
  render: () => (
    <div className="grid w-96 gap-3">
      {(['default', 'muted'] as const).map((variant) => (
        <Item key={variant} variant={variant}>
          <ItemMedia variant="icon">
            <BotIcon />
          </ItemMedia>
          <ItemContent>
            <ItemTitle>Standup bot</ItemTitle>
            <ItemDescription>Variant: {variant}</ItemDescription>
          </ItemContent>
          <ItemActions>
            <Button size="sm" variant="outline">
              Configure
            </Button>
          </ItemActions>
        </Item>
      ))}
    </div>
  ),
};

export const List: Story = {
  render: () => (
    <ItemGroup className="w-80">
      {[
        { name: 'Ada Lovelace', role: 'Owner' },
        { name: 'Grace Brewster Murray Hopper of the United States Navy', role: 'Member' },
        { name: 'Alan Turing', role: 'Guest', bot: true },
      ].map(({ name, role, bot }) => (
        <Item key={name} render={<li />}>
          <ItemMedia>
            <Avatar size="xs" shape={bot ? 'square' : 'circle'}>
              <AvatarFallback seed={name} />
            </Avatar>
          </ItemMedia>
          <ItemContent>
            <ItemTitle className="flex items-center gap-1.5">
              <span className="truncate">{name}</span>
              {bot && (
                <Badge variant="secondary" size="sm">
                  BOT
                </Badge>
              )}
            </ItemTitle>
          </ItemContent>
          <ItemActions>
            <Badge variant="secondary">{role}</Badge>
          </ItemActions>
        </Item>
      ))}
    </ItemGroup>
  ),
};
