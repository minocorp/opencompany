import { useRoomContext, useTranscriptions } from '@livekit/components-react';
import { useEffect, useState } from 'react';
import type { CallParticipant } from '@/entities/call';
import { unknownPerson } from '@/entities/member';

const shown = 3;
/** How long a caption stays once nobody is adding to it. */
const lifetime = 6000;

/** One spoken line, gone a few seconds after its last word. */
function Caption({ speaker, text }: { speaker: string; text: string }) {
  const [expired, setExpired] = useState<string>();
  useEffect(() => {
    const timer = setTimeout(() => setExpired(text), lifetime);
    return () => clearTimeout(timer);
  }, [text]);
  if (expired === text) return null;
  return (
    <p>
      <span className="font-medium text-white/70">{speaker}:</span> {text}
    </p>
  );
}

export function Captions({ people }: { people: Map<string, CallParticipant> }) {
  const room = useRoomContext();
  const segments = useTranscriptions().slice(-shown);
  const speakerOf = (trackSid: string | undefined, fallback: string) => {
    const owner = [room.localParticipant, ...room.remoteParticipants.values()].find(
      (participant) => trackSid !== undefined && participant.trackPublications.has(trackSid),
    );
    return owner?.identity ?? fallback;
  };
  return (
    <div
      role="log"
      aria-label="Captions"
      className="pointer-events-none absolute inset-x-0 bottom-24 mx-auto grid w-fit max-w-[min(48rem,90%)] gap-1 rounded-lg bg-black/60 px-3 py-2 text-sm text-white empty:hidden"
    >
      {segments.map(({ text, participantInfo, streamInfo }) => {
        const speaker = speakerOf(
          streamInfo.attributes?.['lk.transcribed_track_id'],
          participantInfo.identity,
        );
        return (
          <Caption
            key={streamInfo.id}
            speaker={people.get(speaker)?.name ?? unknownPerson}
            text={text}
          />
        );
      })}
    </div>
  );
}
