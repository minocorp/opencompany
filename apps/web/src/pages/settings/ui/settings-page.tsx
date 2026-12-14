import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { PageHeader } from '@/widgets/page-header';
import { ApiKeysSection } from './api-keys-section.tsx';
import { BotsSection } from './bots-section.tsx';
import { InvitationsSection } from './invitations-section.tsx';
import { MembersSection } from './members-section.tsx';

export function SettingsPage({ workspace, viewer }: { workspace: Workspace; viewer: Viewer }) {
  const manager = workspace.role !== 'member';
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Settings" />
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto grid max-w-3xl gap-10 p-6">
          <MembersSection workspace={workspace} viewer={viewer} />
          {manager && <InvitationsSection workspace={workspace} />}
          <BotsSection workspace={workspace} />
          {viewer.kind === 'human' && <ApiKeysSection />}
        </div>
      </div>
    </div>
  );
}
