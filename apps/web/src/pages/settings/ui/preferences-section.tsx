import { useQuery } from '@tanstack/react-query';
import { MonitorIcon, MoonIcon, SunIcon } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useState } from 'react';
import { Switch } from '@opencompany/ui/components/switch';
import { ToggleGroup, ToggleGroupItem } from '@opencompany/ui/components/toggle-group';
import { callsAvailableQuery, devicePreference } from '@/entities/call';
import { NotificationsSwitch, useNotificationsHint } from '@/features/push-notifications';
import { desktop, modifierKey } from '@/shared/lib';
import { SettingRow, SettingsSection } from './section.tsx';

const themes = [
  { value: 'light', label: 'Light', icon: SunIcon },
  { value: 'dark', label: 'Dark', icon: MoonIcon },
  { value: 'system', label: 'System', icon: MonitorIcon },
];

export function PreferencesSection() {
  const { theme = 'system', setTheme } = useTheme();
  const hint = useNotificationsHint();
  const { data: calls } = useQuery(callsAvailableQuery());
  const [devices, setDevices] = useState(devicePreference.get());
  const setDevice = (device: 'microphone' | 'camera', on: boolean) => {
    devicePreference.set({ [device]: on });
    setDevices(devicePreference.get());
  };

  return (
    <>
      <SettingsSection title="Appearance" description="Saved on this device.">
        <SettingRow label="Theme">
          <ToggleGroup
            aria-label="Theme"
            value={[theme]}
            onValueChange={(next) => next[0] && setTheme(next[0])}
          >
            {themes.map(({ value, label, icon: Icon }) => (
              <ToggleGroupItem key={value} value={value}>
                <Icon /> {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </SettingRow>
      </SettingsSection>
      <SettingsSection title="Notifications" description="Saved on this device.">
        <SettingRow
          label="Desktop notifications"
          htmlFor="push-notifications"
          description={
            hint ??
            (desktop
              ? 'Mentions, direct messages and anything you follow, while this app runs. Browsers stay quiet unless you’re away.'
              : 'Mentions, direct messages and anything you follow, even when the tab is closed.')
          }
        >
          <NotificationsSwitch id="push-notifications" />
        </SettingRow>
      </SettingsSection>
      {calls?.available && (
        <SettingsSection title="Calls" description="How you join a call on this device.">
          <SettingRow
            label="Join with microphone on"
            htmlFor="call-microphone"
            description={`Mute or unmute any time with ${modifierKey}⇧M.`}
          >
            <Switch
              id="call-microphone"
              checked={devices.microphone}
              onCheckedChange={(on) => setDevice('microphone', on)}
            />
          </SettingRow>
          <SettingRow label="Join with camera on" htmlFor="call-camera">
            <Switch
              id="call-camera"
              checked={devices.camera}
              onCheckedChange={(on) => setDevice('camera', on)}
            />
          </SettingRow>
        </SettingsSection>
      )}
    </>
  );
}
