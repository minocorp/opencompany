import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from './button.tsx';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from './card.tsx';

const meta = {
  title: 'Primitives/Card',
  component: Card,
  render: (args) => (
    <Card {...args} className="w-80">
      <CardHeader>
        <CardTitle>Weekly sync</CardTitle>
        <CardDescription>Mondays at 10:00</CardDescription>
        <CardAction>
          <Button size="sm" variant="outline">
            Edit
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="text-sm">
        Review last week’s issues and plan the next cycle.
      </CardContent>
      <CardFooter>
        <Button size="sm">Join</Button>
      </CardFooter>
    </Card>
  ),
} satisfies Meta<typeof Card>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Small: Story = { args: { size: 'sm' } };
