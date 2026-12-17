import { useMediaDeviceSelect } from '@livekit/components-react';
import { ChevronUpIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@opencompany/ui/components/dropdown-menu';
import { devicePreference, useDevicePreference } from '@/entities/call';
import { noiseFilterSupported } from '../lib/noise-filter.ts';

const names: Record<MediaDeviceKind, string> = {
  audioinput: 'Microphone',
  audiooutput: 'Speaker',
  videoinput: 'Camera',
};

type Devices = { kind: MediaDeviceKind; select: ReturnType<typeof useMediaDeviceSelect> };

/**
 * Picks which microphone, speaker or camera the call uses; the pick is kept for next time.
 * `children` adds settings below the devices, such as noise suppression.
 */
function DeviceMenu({
  label,
  groups,
  children,
}: {
  label: string;
  groups: Devices[];
  children?: ReactNode;
}) {
  const available = groups.filter(({ select }) => select.devices.length > 0);
  // With no device, or before permission is given, there is nothing to pick.
  if (available.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={label}
            className="-ml-1 rounded-full text-muted-foreground"
          />
        }
      >
        <ChevronUpIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" className="w-72">
        {available.map(({ kind, select }) => (
          <DropdownMenuGroup key={kind}>
            <DropdownMenuLabel>{names[kind]}</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={select.activeDeviceId}
              onValueChange={(value) => {
                const deviceId = String(value);
                select.setActiveMediaDevice(deviceId).then(
                  () => devicePreference.choose(kind, deviceId),
                  () => toast.error(`That ${names[kind].toLowerCase()} didn’t work`),
                );
              }}
            >
              {select.devices.map((device) => (
                <DropdownMenuRadioItem key={device.deviceId} value={device.deviceId} closeOnClick>
                  <span className="truncate">{device.label || names[kind]}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuGroup>
        ))}
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AudioDeviceMenu() {
  const input = useMediaDeviceSelect({ kind: 'audioinput' });
  const output = useMediaDeviceSelect({ kind: 'audiooutput' });
  return (
    <DeviceMenu
      label="Microphone and speaker"
      groups={[
        { kind: 'audioinput', select: input },
        { kind: 'audiooutput', select: output },
      ]}
    >
      {noiseFilterSupported && <NoiseSuppression />}
    </DeviceMenu>
  );
}

export function CameraDeviceMenu() {
  const camera = useMediaDeviceSelect({ kind: 'videoinput' });
  return <DeviceMenu label="Camera" groups={[{ kind: 'videoinput', select: camera }]} />;
}

/** Filters typing, fans and other sounds out of the microphone. */
function NoiseSuppression() {
  const { noiseSuppression } = useDevicePreference();
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuCheckboxItem
        checked={noiseSuppression}
        onCheckedChange={(checked) => devicePreference.set({ noiseSuppression: checked })}
      >
        Noise suppression
      </DropdownMenuCheckboxItem>
    </>
  );
}
