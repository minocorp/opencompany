import {
  isTrackReference,
  useIsMuted,
  useIsSpeaking,
  VideoTrack,
  type TrackReferenceOrPlaceholder,
} from '@livekit/components-react';
import { Track } from 'livekit-client';
import { MicOffIcon, MonitorUpIcon } from 'lucide-react';
import { cn } from '@opencompany/ui/lib/utils';
import type { CallParticipant } from '@/entities/call';
import { UserAvatar } from '@/entities/member';

export function ParticipantTile({
  trackRef,
  person,
  className,
}: {
  trackRef: TrackReferenceOrPlaceholder;
  person: CallParticipant | undefined;
  className?: string;
}) {
  const { participant, source } = trackRef;
  const speaking = useIsSpeaking(participant);
  const microphoneMuted = useIsMuted({ participant, source: Track.Source.Microphone });
  const videoMuted = useIsMuted(trackRef);
  const screen = source === Track.Source.ScreenShare;
  const name = person?.name ?? participant.name ?? 'Someone';

  return (
    <div
      className={cn(
        'relative flex min-h-0 items-center justify-center overflow-hidden rounded-xl bg-muted/60 ring-2 ring-transparent transition-[box-shadow]',
        speaking && !screen && 'ring-emerald-500/80',
        className,
      )}
    >
      {isTrackReference(trackRef) && !videoMuted ? (
        <VideoTrack
          trackRef={trackRef}
          className={cn('size-full', screen ? 'object-contain' : 'object-cover')}
        />
      ) : (
        <UserAvatar
          name={name}
          kind="human"
          src={person?.avatarUrl ?? undefined}
          className="size-[min(5rem,40%)] text-lg"
        />
      )}
      <span className="absolute bottom-2 left-2 flex max-w-[calc(100%-1rem)] items-center gap-1 rounded-md bg-black/55 px-1.5 py-0.5 text-xs font-medium text-white">
        {screen && <MonitorUpIcon className="size-3 shrink-0" />}
        {!screen && microphoneMuted && <MicOffIcon className="size-3 shrink-0 text-red-300" />}
        <span className="truncate">
          {screen ? `${name}’s screen` : name}
          {person?.guest && <span className="text-white/60"> · Guest</span>}
        </span>
      </span>
    </div>
  );
}
