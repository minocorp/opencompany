import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import {
  EmojiPicker,
  EmojiPickerContent,
  EmojiPickerFooter,
  EmojiPickerSearch,
} from './emoji-picker.tsx';

const meta = {
  title: 'Components/EmojiPicker',
  component: EmojiPicker,
  args: { onEmojiSelect: fn(), emojibaseUrl: '/emojibase', className: 'h-80 border' },
  render: (args) => (
    <EmojiPicker {...args}>
      <EmojiPickerSearch />
      <EmojiPickerContent />
      <EmojiPickerFooter />
    </EmojiPicker>
  ),
} satisfies Meta<typeof EmojiPicker>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas }) => {
    const search = canvas.getByRole('searchbox');
    await userEvent.type(search, 'rocket');
    await expect(getComputedStyle(search).outlineStyle).toBe('none');
    await expect(getComputedStyle(search.parentElement!).boxShadow).not.toBe('none');
    const rocket = await canvas.findByRole('gridcell', { name: 'Rocket' }, { timeout: 5000 });
    await userEvent.click(rocket);
    await waitFor(() =>
      expect(args.onEmojiSelect).toHaveBeenCalledWith(expect.objectContaining({ emoji: '🚀' })),
    );
  },
};
