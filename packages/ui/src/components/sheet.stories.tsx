import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from './button.tsx';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from './sheet.tsx';

const meta = {
  title: 'Primitives/Sheet',
  component: Sheet,
  args: { defaultOpen: true },
  render: (args) => (
    <Sheet {...args}>
      <SheetTrigger render={<Button variant="outline" />}>Open thread</SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Thread</SheetTitle>
          <SheetDescription>3 replies in #general</SheetDescription>
        </SheetHeader>
        <SheetFooter>
          <Button>Reply</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  ),
} satisfies Meta<typeof Sheet>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
