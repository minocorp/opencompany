import { useQuery } from '@tanstack/react-query';
import { MonitorIcon, MoonIcon, SunIcon } from 'lucide-react';
import { useTheme } from 'next-themes';
import { Switch } from '@opencompany/ui/components/switch';
import { cn } from '@opencompany/ui/lib/utils';
import { callsAvailableQuery, devicePreference, useDevicePreference } from '@/entities/call';
import { noiseFilterSupported } from '@/features/call';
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
  const devices = useDevicePreference();

  return (
    <>
      <SettingsSection title="Appearance" description="Saved on this device.">
        <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-3 p-4">
          {themes.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={theme === value}
              onClick={() => setTheme(value)}
              className={cn(
                'flex cursor-pointer flex-col items-center gap-2 rounded-lg bg-muted/40 p-4 text-sm text-muted-foreground transition-colors hover:text-foreground',
                theme === value && 'bg-accent font-medium text-foreground',
              )}
            >
              <Icon className="size-5" />
              {label}
            </button>
          ))}
        </div>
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
        <SettingsSection
          title="Calls"
          description="How you join and sound in calls on this device."
        >
          <SettingRow
            label="Join with microphone on"
            htmlFor="call-microphone"
            description={`Mute or unmute any time with ${modifierKey}⇧M.`}
          >
            <Switch
              id="call-microphone"
              checked={devices.microphone}
              onCheckedChange={(microphone) => devicePreference.set({ microphone })}
            />
          </SettingRow>
          <SettingRow label="Join with camera on" htmlFor="call-camera">
            <Switch
              id="call-camera"
              checked={devices.camera}
              onCheckedChange={(camera) => devicePreference.set({ camera })}
            />
          </SettingRow>
          {noiseFilterSupported && (
            <SettingRow
              label="Noise suppression"
              htmlFor="call-noise-suppression"
              description="Filters typing, fans and other sounds around you out of your microphone."
            >
              <Switch
                id="call-noise-suppression"
                checked={devices.noiseSuppression}
                onCheckedChange={(noiseSuppression) => devicePreference.set({ noiseSuppression })}
              />
            </SettingRow>
          )}
        </SettingsSection>
      )}
    </>
  );
}
