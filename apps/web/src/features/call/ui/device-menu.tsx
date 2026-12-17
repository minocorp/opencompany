import { useMediaDeviceSelect } from '@livekit/components-react';
import { ChevronUpIcon } from 'lucide-react';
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

/**
 * Picks which microphone, speaker or camera the call uses, and whether noise is filtered out of
 * the microphone; the picks are kept for next time.
 */
export function DeviceMenu({ label, kinds }: { label: string; kinds: MediaDeviceKind[] }) {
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
        {kinds.map((kind) => (
          <Devices key={kind} kind={kind} />
        ))}
        {kinds.includes('audioinput') && noiseFilterSupported && <NoiseSuppression />}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Devices({ kind }: { kind: MediaDeviceKind }) {
  const { devices, activeDeviceId, setActiveMediaDevice } = useMediaDeviceSelect({ kind });
  if (devices.length === 0) return null;
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>{names[kind]}</DropdownMenuLabel>
      <DropdownMenuRadioGroup
        value={activeDeviceId}
        onValueChange={(value) => {
          const deviceId = String(value);
          setActiveMediaDevice(deviceId).then(
            () => devicePreference.choose(kind, deviceId),
            () => toast.error(`That ${names[kind].toLowerCase()} didn’t work`),
          );
        }}
      >
        {devices.map((device) => (
          <DropdownMenuRadioItem key={device.deviceId} value={device.deviceId} closeOnClick>
            <span className="truncate">{device.label || names[kind]}</span>
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </DropdownMenuGroup>
  );
}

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
