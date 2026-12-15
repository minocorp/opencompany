import type { Meta, StoryObj } from '@storybook/react-vite';
import { ArrowUpIcon, CopyIcon, SearchIcon } from 'lucide-react';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
} from './input-group.tsx';
import { Kbd } from './kbd.tsx';

const meta = {
  title: 'Components/InputGroup',
  component: InputGroup,
} satisfies Meta<typeof InputGroup>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Search: Story = {
  render: () => (
    <InputGroup className="w-72">
      <InputGroupAddon>
        <SearchIcon />
      </InputGroupAddon>
      <InputGroupInput aria-label="Search" placeholder="Search" />
      <InputGroupAddon align="inline-end">
        <Kbd>⌘K</Kbd>
      </InputGroupAddon>
    </InputGroup>
  ),
};

export const Address: Story = {
  render: () => (
    <InputGroup className="w-80">
      <InputGroupAddon>
        <InputGroupText>opencompany.app/</InputGroupText>
      </InputGroupAddon>
      <InputGroupInput aria-label="Workspace address" defaultValue="minocorp" />
      <InputGroupAddon align="inline-end">
        <InputGroupButton size="icon-xs" aria-label="Copy address">
          <CopyIcon />
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  ),
};

export const Composer: Story = {
  render: () => (
    <InputGroup className="w-96">
      <InputGroupTextarea aria-label="Message" placeholder="Message #general" />
      <InputGroupAddon align="block-end">
        <InputGroupText className="text-xs">Shift + Enter for a new line</InputGroupText>
        <InputGroupButton
          size="icon-xs"
          variant="default"
          className="ml-auto rounded-full"
          aria-label="Send"
        >
          <ArrowUpIcon />
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  ),
};
