import type { Meta, StoryObj } from '@storybook/react-vite';

const scale = [
  { name: 'text-2xl', size: '24px', use: 'Page titles', className: 'text-2xl font-semibold' },
  {
    name: 'text-xl',
    size: '20px',
    use: 'Dialog and section titles',
    className: 'text-xl font-semibold',
  },
  { name: 'text-lg', size: '18px', use: 'Large headings', className: 'text-lg font-medium' },
  { name: 'text-base', size: '16px', use: 'Documents', className: 'text-base' },
  { name: 'text-md', size: '14px', use: 'Messages, descriptions, comments', className: 'text-md' },
  {
    name: 'text-sm',
    size: '13px',
    use: 'Interface: lists, menus, buttons, sidebar',
    className: 'text-sm',
  },
  { name: 'text-code', size: '13px', use: 'Code', className: 'font-mono text-code' },
  { name: 'text-xs', size: '12px', use: 'Captions, metadata', className: 'text-xs' },
  { name: 'text-2xs', size: '11px', use: 'Badges, timestamps, counters', className: 'text-2xs' },
];

function Typography() {
  return (
    <div className="grid w-[44rem] gap-8 bg-background p-6 text-foreground">
      <table className="w-full text-left">
        <thead className="text-xs text-muted-foreground">
          <tr>
            <th className="pb-2 font-medium">Token</th>
            <th className="pb-2 font-medium">Size</th>
            <th className="pb-2 font-medium">Sample</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {scale.map(({ name, size, use, className }) => (
            <tr key={name}>
              <td className="py-3 pr-4 align-baseline font-mono text-xs">{name}</td>
              <td className="py-3 pr-4 align-baseline text-xs text-muted-foreground tabular-nums">
                {size}
              </td>
              <td className={`py-3 align-baseline ${className}`}>{use}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <section className="grid gap-2">
        <h2 className="text-sm font-semibold">Weights</h2>
        <p className="flex gap-6 text-sm">
          <span className="font-normal">Regular 400</span>
          <span className="font-medium">Medium 500</span>
          <span className="font-semibold">Semibold 600</span>
        </p>
        <p className="text-xs text-muted-foreground">
          Geist for interface, Geist Mono for code. Use tabular-nums for counts and times.
        </p>
      </section>
      <section className="grid gap-2">
        <h2 className="text-sm font-semibold">Radius</h2>
        <div className="flex items-end gap-4">
          {['rounded-sm', 'rounded-md', 'rounded-lg', 'rounded-xl', 'rounded-2xl'].map((radius) => (
            <div key={radius} className="grid justify-items-center gap-1">
              <span aria-hidden className={`size-12 border bg-muted ${radius}`} />
              <code className="font-mono text-2xs text-muted-foreground">{radius}</code>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

const meta = {
  title: 'Foundations/Typography',
  component: Typography,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Typography>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
