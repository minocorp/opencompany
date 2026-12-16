import { ChevronsUpDownIcon } from 'lucide-react';
import { useMemo } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { Switch } from '@opencompany/ui/components/switch';
import { useProfile, type Viewer } from '@/entities/session';
import { deviceTimeZone } from '@/shared/lib';
import { OptionPicker } from '@/shared/ui';
import { timeZoneLabel, timeZoneOptions } from '../lib/time-zones.ts';
import { SettingRow } from './section.tsx';

export function TimeZoneRows({ viewer }: { viewer: Viewer }) {
  const { update } = useProfile();
  const options = useMemo(() => timeZoneOptions(), []);
  const automatic = viewer.timeZoneAutomatic;

  return (
    <>
      <SettingRow
        label="Set time zone automatically"
        htmlFor="time-zone-automatic"
        description="Follows the device you’re using, so people see your local time."
      >
        <Switch
          id="time-zone-automatic"
          checked={automatic}
          disabled={update.isPending}
          onCheckedChange={(on) =>
            update.mutate({
              timeZoneAutomatic: on,
              ...(on && { timeZone: deviceTimeZone() }),
            })
          }
        />
      </SettingRow>
      <SettingRow label="Time zone">
        {automatic ? (
          <span className="text-sm text-muted-foreground">
            {viewer.timeZone ? timeZoneLabel(viewer.timeZone) : 'Not set yet'}
          </span>
        ) : (
          <OptionPicker
            trigger={
              <Button variant="outline" size="sm" className="w-56 justify-between font-normal">
                <span className="truncate">
                  {viewer.timeZone ? timeZoneLabel(viewer.timeZone) : 'Pick a time zone'}
                </span>
                <ChevronsUpDownIcon className="text-muted-foreground" />
              </Button>
            }
            options={options}
            selected={(value) => value === viewer.timeZone}
            onSelect={(timeZone) => update.mutate({ timeZone })}
            placeholder="Search cities or offsets…"
            align="end"
            className="w-72"
          />
        )}
      </SettingRow>
    </>
  );
}
