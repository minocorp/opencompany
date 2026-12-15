import type { Meta, StoryObj } from '@storybook/react-vite';
import { CopyIcon, PencilIcon, Trash2Icon } from 'lucide-react';
import { expect, fn, fireEvent, screen, userEvent, waitFor } from 'storybook/test';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from './context-menu.tsx';

const meta = {
  title: 'Primitives/ContextMenu',
  component: ContextMenu,
  args: { onOpenChange: fn() },
  render: (args) => (
    <ContextMenu {...args}>
      <ContextMenuTrigger className="flex h-32 w-72 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
        Right-click here
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-44">
        <ContextMenuItem>
          <CopyIcon /> Copy text
          <ContextMenuShortcut>⌘C</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem>
          <PencilIcon /> Edit
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem variant="destructive">
          <Trash2Icon /> Delete
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  ),
} satisfies Meta<typeof ContextMenu>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas }) => {
    await fireEvent.contextMenu(canvas.getByText('Right-click here'));
    const menu = await screen.findByRole('menu');
    await expect(menu).toHaveTextContent('Copy text');
    await userEvent.click(screen.getByRole('menuitem', { name: /Edit/ }));
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await expect(args.onOpenChange).toHaveBeenCalledWith(true, expect.anything());
  },
};
