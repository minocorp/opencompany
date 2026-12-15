import type { Meta, StoryObj } from '@storybook/react-vite';
import { FileTextIcon, HashIcon, PlusIcon, SettingsIcon } from 'lucide-react';
import { expect, userEvent, waitFor } from 'storybook/test';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from './command.tsx';

const meta = {
  title: 'Components/Command',
  component: Command,
  render: (args) => (
    <Command {...args} className="w-96 rounded-xl border">
      <CommandInput placeholder="Search or jump to…" />
      <CommandList>
        <CommandEmpty>Nothing found.</CommandEmpty>
        <CommandGroup heading="Jump to">
          <CommandItem>
            <HashIcon /> general
          </CommandItem>
          <CommandItem>
            <FileTextIcon /> Roadmap
          </CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Actions">
          <CommandItem>
            <PlusIcon /> New issue
            <CommandShortcut>C</CommandShortcut>
          </CommandItem>
          <CommandItem>
            <SettingsIcon /> Settings
            <CommandShortcut>⌘,</CommandShortcut>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </Command>
  ),
} satisfies Meta<typeof Command>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByRole('combobox'), 'road');
    const roadmap = canvas.getByRole('option', { name: 'Roadmap' });
    await waitFor(() => expect(roadmap).toHaveAttribute('aria-selected', 'true'));
    await expect(canvas.getByRole('combobox')).toHaveAttribute('aria-activedescendant', roadmap.id);
    await expect(canvas.queryByRole('option', { name: 'general' })).toBeNull();
  },
};
