import type { Meta, StoryObj } from '@storybook/react-vite';
import { KanbanIcon, ListIcon } from 'lucide-react';
import { useState } from 'react';
import { expect, userEvent } from 'storybook/test';
import { ToggleGroup, ToggleGroupItem } from './toggle-group.tsx';

const meta = {
  title: 'Primitives/ToggleGroup',
  component: ToggleGroup,
} satisfies Meta<typeof ToggleGroup>;

export default meta;

type Story = StoryObj<typeof meta>;

export const View: Story = {
  render: function Render() {
    const [view, setView] = useState('list');
    return (
      <ToggleGroup
        aria-label="View"
        value={[view]}
        onValueChange={(next: string[]) => next[0] && setView(next[0])}
      >
        <ToggleGroupItem value="list">
          <ListIcon /> List
        </ToggleGroupItem>
        <ToggleGroupItem value="board">
          <KanbanIcon /> Board
        </ToggleGroupItem>
      </ToggleGroup>
    );
  },
  play: async ({ canvas }) => {
    const board = canvas.getByRole('button', { name: 'Board' });
    await userEvent.click(board);
    await expect(board).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.getByRole('button', { name: 'List' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  },
};

export const Lengths: Story = {
  render: () => (
    <ToggleGroup aria-label="Cycle length" defaultValue={['2']}>
      {['Off', '1', '2', '3', '4'].map((weeks) => (
        <ToggleGroupItem key={weeks} value={weeks}>
          {weeks === 'Off' ? weeks : `${weeks} wk`}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  ),
};
