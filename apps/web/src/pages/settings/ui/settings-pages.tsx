import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { useDocumentTitle } from '@/shared/lib';
import { ApiKeysSection } from './api-keys-section.tsx';
import { BotsSection } from './bots-section.tsx';
import { GeneralSection } from './general-section.tsx';
import { InvitationsSection } from './invitations-section.tsx';
import { MembersSection } from './members-section.tsx';

export function GeneralSettings({ workspace }: { workspace: Workspace }) {
  useDocumentTitle('General settings', workspace.name);
  return <GeneralSection workspace={workspace} />;
}

export function MemberSettings({ workspace, viewer }: { workspace: Workspace; viewer: Viewer }) {
  useDocumentTitle('Members', workspace.name);
  return (
    <>
      <MembersSection workspace={workspace} viewer={viewer} />
      {workspace.role !== 'member' && <InvitationsSection workspace={workspace} />}
    </>
  );
}

export function BotSettings({ workspace }: { workspace: Workspace }) {
  useDocumentTitle('Bots', workspace.name);
  return <BotsSection workspace={workspace} />;
}

export function ApiKeySettings({ workspace }: { workspace: Workspace }) {
  useDocumentTitle('API keys', workspace.name);
  return <ApiKeysSection />;
}
