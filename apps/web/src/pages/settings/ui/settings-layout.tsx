import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { PageHeader } from '@/widgets/page-header';

const workspaceSections = [
  { to: '/$workspace/settings/general', label: 'General' },
  { to: '/$workspace/settings/members', label: 'Members' },
  { to: '/$workspace/settings/bots', label: 'Bots' },
] as const;

const accountSections = [{ to: '/$workspace/settings/api-keys', label: 'API keys' }] as const;

function NavGroup({
  label,
  sections,
  workspace,
}: {
  label: string;
  sections: ReadonlyArray<{ to: string; label: string }>;
  workspace: Workspace;
}) {
  return (
    <div className="flex gap-1 md:grid md:gap-0.5">
      <p className="hidden px-2 pb-1 text-xs font-medium text-muted-foreground md:block">{label}</p>
      {sections.map((section) => (
        <Link
          key={section.to}
          to={section.to}
          params={{ workspace: workspace.slug }}
          className="rounded-md px-2 py-1.5 text-sm whitespace-nowrap text-muted-foreground hover:bg-muted hover:text-foreground"
          activeProps={{ className: 'bg-muted font-medium text-foreground' }}
        >
          {section.label}
        </Link>
      ))}
    </div>
  );
}

export function SettingsLayout({
  workspace,
  viewer,
  children,
}: {
  workspace: Workspace;
  viewer: Viewer;
  children: ReactNode;
}) {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Settings" />
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <nav
          aria-label="Settings"
          className="flex shrink-0 gap-1 overflow-x-auto border-b p-2 md:w-52 md:flex-col md:gap-5 md:overflow-visible md:border-r md:border-b-0 md:p-3"
        >
          <NavGroup label="Workspace" sections={workspaceSections} workspace={workspace} />
          {viewer.kind === 'human' && (
            <NavGroup label="Account" sections={accountSections} workspace={workspace} />
          )}
        </nav>
        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto grid max-w-3xl gap-10 p-6">{children}</div>
        </div>
      </div>
    </div>
  );
}
