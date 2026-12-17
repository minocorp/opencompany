import { useLocalParticipant } from '@livekit/components-react';
import {
  MicIcon,
  MicOffIcon,
  MonitorUpIcon,
  PhoneOffIcon,
  VideoIcon,
  VideoOffIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { cn } from '@opencompany/ui/lib/utils';
import { modifierKey } from '@/shared/lib';
import { applyDevice, useCallSession } from '../model/call-session.tsx';
import { DeviceMenu } from './device-menu.tsx';

function Control({
  label,
  pressed,
  variant,
  onClick,
  size,
  children,
}: {
  label: string;
  pressed?: boolean;
  variant: 'secondary' | 'ghost' | 'destructive';
  onClick: () => void;
  size: 'sm' | 'lg';
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            size={size === 'lg' ? 'icon-lg' : 'icon-sm'}
            variant={variant}
            aria-label={label}
            aria-pressed={pressed}
            className={cn(
              size === 'lg' && 'rounded-full',
              variant === 'ghost' && 'text-muted-foreground',
            )}
            onClick={onClick}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

const screenShareSupported = () => typeof navigator.mediaDevices?.getDisplayMedia === 'function';

/** Mute, camera, screen and leave. The large set on the call screen also picks devices. */
export function CallControls({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  const { room, leave } = useCallSession();
  const { isMicrophoneEnabled, isCameraEnabled, isScreenShareEnabled } = useLocalParticipant();
  const large = size === 'lg';
  return (
    <div className={cn('flex items-center', large ? 'gap-2' : 'gap-1')}>
      <Control
        size={size}
        label={`${isMicrophoneEnabled ? 'Mute' : 'Unmute'} (${modifierKey}⇧M)`}
        pressed={isMicrophoneEnabled}
        variant={isMicrophoneEnabled ? 'secondary' : 'destructive'}
        onClick={() => void applyDevice(room, 'microphone', !isMicrophoneEnabled)}
      >
        {isMicrophoneEnabled ? <MicIcon /> : <MicOffIcon />}
      </Control>
      {large && <DeviceMenu label="Microphone and speaker" kinds={['audioinput', 'audiooutput']} />}
      <Control
        size={size}
        label={isCameraEnabled ? 'Turn off camera' : 'Turn on camera'}
        pressed={isCameraEnabled}
        variant={isCameraEnabled ? 'secondary' : 'ghost'}
        onClick={() => void applyDevice(room, 'camera', !isCameraEnabled)}
      >
        {isCameraEnabled ? <VideoIcon /> : <VideoOffIcon />}
      </Control>
      {large && <DeviceMenu label="Camera" kinds={['videoinput']} />}
      {screenShareSupported() && (
        <Control
          size={size}
          label={isScreenShareEnabled ? 'Stop sharing' : 'Share screen'}
          pressed={isScreenShareEnabled}
          variant={isScreenShareEnabled ? 'secondary' : 'ghost'}
          onClick={() =>
            void room.localParticipant
              .setScreenShareEnabled(!isScreenShareEnabled, { audio: true })
              .catch(() => {
                if (!isScreenShareEnabled) toast.error('Screen sharing was not started');
              })
          }
        >
          <MonitorUpIcon />
        </Control>
      )}
      {large ? (
        <Button
          size="lg"
          variant="destructive"
          className="ml-2 rounded-full"
          onClick={() => void leave()}
        >
          <PhoneOffIcon /> Leave
        </Button>
      ) : (
        <Control size={size} label="Leave call" variant="destructive" onClick={() => void leave()}>
          <PhoneOffIcon />
        </Control>
      )}
    </div>
  );
}
