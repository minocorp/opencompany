import {
  isTrackReference,
  useIsMuted,
  useIsSpeaking,
  useParticipantAttribute,
  VideoTrack,
  type TrackReferenceOrPlaceholder,
} from '@livekit/components-react';
import { Track } from 'livekit-client';
import { EarOffIcon, MicOffIcon, MonitorUpIcon } from 'lucide-react';
import { cn } from '@opencompany/ui/lib/utils';
import type { Call, CallParticipant } from '@/entities/call';
import { unknownPerson, UserAvatar } from '@/entities/member';
import { BotTileMenu } from './bot-tile-menu.tsx';

const agentStates: Record<string, string> = {
  initializing: 'Starting…',
  listening: 'Listening',
  thinking: 'Thinking…',
  speaking: 'Speaking',
};

export function ParticipantTile({
  trackRef,
  person,
  seat,
  callId,
  className,
}: {
  trackRef: TrackReferenceOrPlaceholder;
  person: CallParticipant | undefined;
  seat?: Call['bots'][number] | undefined;
  callId?: string | undefined;
  className?: string;
}) {
  const agentState = useParticipantAttribute('lk.agent.state', {
    participant: trackRef.participant,
  });
  const { participant, source } = trackRef;
  const speaking = useIsSpeaking(participant);
  const microphoneMuted = useIsMuted({ participant, source: Track.Source.Microphone });
  const videoMuted = useIsMuted(trackRef);
  const screen = source === Track.Source.ScreenShare;
  const name = person?.name ?? participant.name ?? unknownPerson;
  const bot = person?.bot === true;
  const state = bot && !screen ? (agentStates[agentState] ?? 'Connected') : null;

  return (
    <div
      className={cn(
        'relative flex min-h-0 items-center justify-center overflow-hidden rounded-xl bg-muted/60 ring-2 ring-transparent transition-[box-shadow]',
        speaking && !screen && 'ring-success/80',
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
          seed={person?.userId ?? participant.identity}
          kind={bot ? 'bot' : 'human'}
          src={person?.avatarUrl ?? undefined}
          className="size-[min(5rem,40%)] text-lg"
        />
      )}
      <span className="absolute bottom-2 left-2 flex max-w-[calc(100%-1rem)] items-center gap-1 rounded-md bg-black/55 px-1.5 py-0.5 text-xs font-medium text-white">
        {screen && <MonitorUpIcon className="size-3 shrink-0" />}
        {!screen && microphoneMuted && <MicOffIcon className="size-3 shrink-0 text-red-300" />}
        {seat && !seat.listening && <EarOffIcon className="size-3 shrink-0 text-white/70" />}
        <span className="truncate">
          {screen ? `${name}’s screen` : name}
          {person?.guest && !bot && <span className="text-white/60"> · Guest</span>}
          {state && <span className="text-white/60"> · {state}</span>}
        </span>
      </span>
      {seat && callId && !screen && <BotTileMenu callId={callId} seat={seat} />}
    </div>
  );
}
