import type { Meta, StoryObj } from '@storybook/react-vite';
import { BotIcon, ChevronRightIcon } from 'lucide-react';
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
  ItemSeparator,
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
      {(['default', 'outline', 'muted'] as const).map((variant) => (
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
    <ItemGroup className="w-96 rounded-lg border">
      {[
        { name: 'Ada Lovelace', role: 'Owner' },
        { name: 'Grace Hopper', role: 'Member' },
        { name: 'Alan Turing', role: 'Guest' },
      ].map(({ name, role }, index) => (
        <div key={name} role="listitem">
          {index > 0 && <ItemSeparator />}
          <Item size="sm">
            <ItemMedia>
              <Avatar size="sm">
                <AvatarFallback>{name.slice(0, 1)}</AvatarFallback>
              </Avatar>
            </ItemMedia>
            <ItemContent>
              <ItemTitle>{name}</ItemTitle>
            </ItemContent>
            <ItemActions>
              <Badge variant="secondary">{role}</Badge>
              <ChevronRightIcon className="size-4 text-muted-foreground" />
            </ItemActions>
          </Item>
        </div>
      ))}
    </ItemGroup>
  ),
};
