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

function Control({
  label,
  active,
  onClick,
  size,
  destructive = false,
  children,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  size: 'sm' | 'lg';
  destructive?: boolean;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            size={size === 'lg' ? 'icon-lg' : 'icon-sm'}
            variant={destructive ? 'destructive' : active ? 'secondary' : 'ghost'}
            aria-label={label}
            aria-pressed={destructive ? undefined : active}
            className={cn(
              size === 'lg' && 'rounded-full',
              !destructive && !active && 'text-muted-foreground',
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

export function CallControls({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  const { room, leave } = useCallSession();
  const { isMicrophoneEnabled, isCameraEnabled, isScreenShareEnabled } = useLocalParticipant();
  return (
    <div className="flex items-center gap-1">
      <Control
        size={size}
        label={`${isMicrophoneEnabled ? 'Mute' : 'Unmute'} (${modifierKey}⇧M)`}
        active={isMicrophoneEnabled}
        onClick={() => void applyDevice(room, 'microphone', !isMicrophoneEnabled)}
      >
        {isMicrophoneEnabled ? <MicIcon /> : <MicOffIcon />}
      </Control>
      <Control
        size={size}
        label={isCameraEnabled ? 'Turn off camera' : 'Turn on camera'}
        active={isCameraEnabled}
        onClick={() => void applyDevice(room, 'camera', !isCameraEnabled)}
      >
        {isCameraEnabled ? <VideoIcon /> : <VideoOffIcon />}
      </Control>
      {screenShareSupported() && (
        <Control
          size={size}
          label={isScreenShareEnabled ? 'Stop sharing' : 'Share screen'}
          active={isScreenShareEnabled}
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
      <Control
        size={size}
        label="Leave call"
        active={false}
        destructive
        onClick={() => void leave()}
      >
        <PhoneOffIcon />
      </Control>
    </div>
  );
}
