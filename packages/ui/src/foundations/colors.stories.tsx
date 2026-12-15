import type { Meta, StoryObj } from '@storybook/react-vite';

type Swatch = { token: string; note: string };

const groups: { title: string; swatches: Swatch[] }[] = [
  {
    title: 'Surfaces',
    swatches: [
      { token: 'background', note: 'The page' },
      { token: 'card', note: 'Cards and panels' },
      { token: 'popover', note: 'Menus, popovers, dialogs' },
      { token: 'muted', note: 'Wells, code, chips' },
      { token: 'accent', note: 'Hover and selected rows' },
      { token: 'sidebar', note: 'App sidebar' },
    ],
  },
  {
    title: 'Content',
    swatches: [
      { token: 'foreground', note: 'Body text' },
      { token: 'muted-foreground', note: 'Secondary text, 4.5:1 on muted' },
      { token: 'primary', note: 'Main action, monochrome' },
      { token: 'border', note: 'Hairlines, 8% alpha' },
      { token: 'input', note: 'Field edges, 12% alpha' },
      { token: 'field', note: 'Field fill' },
      { token: 'control', note: 'Checkbox and switch edges' },
      { token: 'ring', note: 'Keyboard focus' },
    ],
  },
  {
    title: 'Feedback',
    swatches: [
      { token: 'success', note: 'Live, online, done' },
      { token: 'warning', note: 'Needs attention' },
      { token: 'info', note: 'Neutral emphasis, drop targets' },
      { token: 'destructive', note: 'Errors, deletion, unread line' },
      { token: 'highlight', note: 'Favorites, search matches' },
    ],
  },
  {
    title: 'Status',
    swatches: [
      { token: 'status-backlog', note: 'Backlog' },
      { token: 'status-todo', note: 'Todo, planned' },
      { token: 'status-progress', note: 'In progress' },
      { token: 'status-paused', note: 'Paused' },
      { token: 'status-done', note: 'Done' },
      { token: 'status-canceled', note: 'Canceled' },
    ],
  },
  {
    title: 'Charts',
    swatches: [1, 2, 3, 4, 5].map((n) => ({ token: `chart-${n}`, note: `Series ${n}` })),
  },
];

function Palette() {
  return (
    <div className="grid w-[44rem] gap-8 bg-background p-6 text-foreground">
      {groups.map(({ title, swatches }) => (
        <section key={title} className="grid gap-3">
          <h2 className="text-sm font-semibold">{title}</h2>
          <ul className="grid grid-cols-3 gap-3">
            {swatches.map(({ token, note }) => (
              <li key={token} className="flex items-center gap-3">
                <span
                  aria-hidden
                  className="size-9 shrink-0 rounded-md ring-1 ring-foreground/10 ring-inset"
                  style={{ background: `var(--${token})` }}
                />
                <span className="grid min-w-0">
                  <code className="truncate font-mono text-xs">{token}</code>
                  <span className="truncate text-xs text-muted-foreground">{note}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section className="grid gap-3">
        <h2 className="text-sm font-semibold">Elevation</h2>
        <div className="flex gap-6 p-2">
          <div className="grid h-20 w-40 place-items-center rounded-xl bg-popover text-xs text-muted-foreground shadow-popover">
            shadow-popover
          </div>
          <div className="grid h-20 w-40 place-items-center rounded-xl bg-popover text-xs text-muted-foreground shadow-dialog">
            shadow-dialog
          </div>
        </div>
      </section>
      <section className="grid gap-3">
        <h2 className="text-sm font-semibold">Feedback as text</h2>
        <div className="flex flex-wrap gap-4 text-sm">
          <span className="text-success">Success text</span>
          <span className="text-warning">Warning text</span>
          <span className="text-info">Info text</span>
          <span className="text-destructive">Destructive text</span>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          {(['success', 'warning', 'info', 'destructive'] as const).map((tone) => (
            <span
              key={tone}
              className="rounded-md px-2 py-1"
              style={{
                background: `var(--${tone})`,
                color: `var(--${tone}-foreground)`,
              }}
            >
              Solid {tone}
            </span>
          ))}
        </div>
      </section>
    </div>
  );
}

const meta = {
  title: 'Foundations/Colors',
  component: Palette,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Palette>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Light: Story = {};

export const Dark: Story = { globals: { theme: 'dark' } };
