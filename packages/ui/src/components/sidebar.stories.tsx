import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent } from 'storybook/test';
import { FileTextIcon, HashIcon, InboxIcon, SearchIcon } from 'lucide-react';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from './sidebar.tsx';
import { avatarGradient } from './avatar.tsx';

const meta = {
  title: 'Components/Sidebar',
  component: Sidebar,
  parameters: { layout: 'fullscreen' },
  render: (args) => (
    <SidebarProvider className="min-h-[32rem]">
      <Sidebar {...args}>
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton>
                <span
                  aria-hidden
                  className="size-5 rounded-[28%]"
                  style={{ backgroundImage: avatarGradient('minocorp') }}
                />
                minocorp
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton>
                  <SearchIcon /> Search
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton isActive>
                  <InboxIcon /> Inbox
                </SidebarMenuButton>
                <SidebarMenuBadge>3</SidebarMenuBadge>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroup>
          <SidebarGroup>
            <SidebarGroupLabel>Channels</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {['general', 'design', 'random'].map((name) => (
                  <SidebarMenuItem key={name}>
                    <SidebarMenuButton>
                      <HashIcon /> {name}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
          <SidebarGroup>
            <SidebarGroupLabel>Pages</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {['Roadmap', 'Onboarding'].map((name) => (
                  <SidebarMenuItem key={name}>
                    <SidebarMenuButton>
                      <FileTextIcon /> {name}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
      </Sidebar>
      <SidebarInset>
        <header className="flex h-12 items-center gap-2 px-3">
          <SidebarTrigger />
          <h1 className="text-sm font-medium">Inbox</h1>
        </header>
      </SidebarInset>
    </SidebarProvider>
  ),
} satisfies Meta<typeof Sidebar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Floating: Story = { args: { variant: 'floating' } };

export const Inset: Story = { args: { variant: 'inset' } };

function SidebarState() {
  const { open, openMobile } = useSidebar();
  return <p data-testid="sidebar-state">{`${open} ${openMobile}`}</p>;
}

/** An editor that takes ⌘B for bold keeps it: the sidebar shortcut leaves handled keys alone. */
export const BoldInAnEditor: Story = {
  render: () => (
    <SidebarProvider>
      <textarea
        aria-label="Message"
        onKeyDown={(event) => {
          if (event.key === 'b' && (event.metaKey || event.ctrlKey)) event.preventDefault();
        }}
      />
      <SidebarState />
    </SidebarProvider>
  ),
  play: async ({ canvas }) => {
    const state = canvas.getByTestId('sidebar-state');
    const before = state.textContent ?? '';
    await userEvent.click(canvas.getByRole('textbox', { name: 'Message' }));
    await userEvent.keyboard('{Control>}b{/Control}');
    await expect(state).toHaveTextContent(before);
  },
};
