import type { Meta, StoryObj } from '@storybook/react-vite';
import { toast } from 'sonner';
import { expect, screen, userEvent, waitFor } from 'storybook/test';
import { Button } from './button.tsx';
import { Toaster } from './sonner.tsx';

const meta = {
  title: 'Components/Toaster',
  component: Toaster,
  render: (args) => (
    <>
      <Toaster {...args} />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => toast('Link copied')}>
          Default
        </Button>
        <Button variant="outline" onClick={() => toast.success('Issue created')}>
          Success
        </Button>
        <Button variant="outline" onClick={() => toast.warning('You are offline')}>
          Warning
        </Button>
        <Button variant="outline" onClick={() => toast.error('Couldn’t send message')}>
          Error
        </Button>
      </div>
    </>
  ),
} satisfies Meta<typeof Toaster>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Success' }));
    const message = await screen.findByText('Issue created');
    await waitFor(() => expect(message).toBeVisible());
    const toastElement = message.closest<HTMLElement>('[data-sonner-toast]')!;
    await expect(getComputedStyle(toastElement).borderTopWidth).toBe('0px');
  },
};
