import { useRoomContext, useTranscriptions } from '@livekit/components-react';
import type { CallParticipant } from '@/entities/call';
import { unknownPerson } from '@/entities/member';

const shown = 3;

export function Captions({ people }: { people: Map<string, CallParticipant> }) {
  const room = useRoomContext();
  const segments = useTranscriptions().slice(-shown);
  if (segments.length === 0) return null;
  const speakerOf = (trackSid: string | undefined, fallback: string) => {
    const owner = [room.localParticipant, ...room.remoteParticipants.values()].find(
      (participant) => trackSid !== undefined && participant.trackPublications.has(trackSid),
    );
    return owner?.identity ?? fallback;
  };
  return (
    <div
      aria-live="polite"
      aria-label="Captions"
      className="pointer-events-none absolute inset-x-0 bottom-20 mx-auto grid w-fit max-w-[min(48rem,90%)] gap-1 rounded-lg bg-black/70 px-3 py-2 text-sm text-white"
    >
      {segments.map(({ text, participantInfo, streamInfo }) => {
        const speaker = speakerOf(
          streamInfo.attributes?.['lk.transcribed_track_id'],
          participantInfo.identity,
        );
        return (
          <p key={streamInfo.id}>
            <span className="font-medium text-white/70">
              {people.get(speaker)?.name ?? unknownPerson}:
            </span>{' '}
            {text}
          </p>
        );
      })}
    </div>
  );
}
