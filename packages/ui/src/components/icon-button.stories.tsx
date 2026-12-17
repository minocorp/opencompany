import type { Meta, StoryObj } from '@storybook/react-vite';
import { MessageSquareIcon, StarIcon, Trash2Icon } from 'lucide-react';
import { expect, fn, screen, userEvent, waitFor } from 'storybook/test';
import { IconButton } from './icon-button.tsx';
import { Kbd } from './kbd.tsx';

const meta = {
  title: 'Primitives/IconButton',
  component: IconButton,
  args: { label: 'Comments', onClick: fn(), children: <MessageSquareIcon /> },
} satisfies Meta<typeof IconButton>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas }) => {
    const button = canvas.getByRole('button', { name: 'Comments' });
    await userEvent.hover(button);
    const tip = await screen.findByText('Comments');
    await waitFor(() => expect(tip).toBeVisible());
    await userEvent.click(button);
    await expect(args.onClick).toHaveBeenCalledOnce();
  },
};

export const Pressed: Story = {
  args: { label: 'Add to favorites', 'aria-pressed': true, children: <StarIcon /> },
};

export const WithShortcut: Story = {
  args: {
    label: 'New issue',
    tooltip: (
      <>
        New issue <Kbd>C</Kbd>
      </>
    ),
  },
};

export const Destructive: Story = {
  args: { label: 'Delete', variant: 'ghost-destructive', children: <Trash2Icon /> },
};
