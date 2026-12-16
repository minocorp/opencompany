import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { ApiKeysSection } from './api-keys-section.tsx';
import { BotsSection } from './bots-section.tsx';
import { ConnectedAppsSection } from './connected-apps-section.tsx';
import { GeneralSection } from './general-section.tsx';
import { InvitationsSection } from './invitations-section.tsx';
import { MembersSection } from './members-section.tsx';
import { PreferencesSection } from './preferences-section.tsx';
import { ProfileSection } from './profile-section.tsx';
import { SecuritySection } from './security-section.tsx';
import { SettingsPage } from './settings-page.tsx';
import { TranscriptsSection } from './transcripts-section.tsx';

export function GeneralSettings({ workspace }: { workspace: Workspace }) {
  return (
    <SettingsPage title="General" workspace={workspace}>
      <GeneralSection workspace={workspace} />
      {workspace.role !== 'member' && <TranscriptsSection workspace={workspace} />}
    </SettingsPage>
  );
}

export function MemberSettings({ workspace, viewer }: { workspace: Workspace; viewer: Viewer }) {
  return (
    <SettingsPage title="Members" workspace={workspace}>
      <MembersSection workspace={workspace} viewer={viewer} />
      {workspace.role !== 'member' && <InvitationsSection workspace={workspace} />}
    </SettingsPage>
  );
}

export function BotSettings({ workspace }: { workspace: Workspace }) {
  return (
    <SettingsPage title="Bots" workspace={workspace}>
      <BotsSection workspace={workspace} />
    </SettingsPage>
  );
}

export function ApiKeySettings({ workspace }: { workspace: Workspace }) {
  return (
    <SettingsPage title="API keys" workspace={workspace}>
      <ApiKeysSection />
    </SettingsPage>
  );
}

export function ProfileSettings({ workspace, viewer }: { workspace: Workspace; viewer: Viewer }) {
  return (
    <SettingsPage title="Profile" workspace={workspace}>
      <ProfileSection key={viewer.name} viewer={viewer} />
    </SettingsPage>
  );
}

export function PreferenceSettings({ workspace }: { workspace: Workspace }) {
  return (
    <SettingsPage title="Preferences" workspace={workspace}>
      <PreferencesSection />
    </SettingsPage>
  );
}

export function SecuritySettings({
  workspace,
  error,
}: {
  workspace: Workspace;
  error: string | undefined;
}) {
  return (
    <SettingsPage title="Security" workspace={workspace}>
      <SecuritySection error={error} />
      <ConnectedAppsSection />
    </SettingsPage>
  );
}
