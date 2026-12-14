import { useLocalParticipant, useRemoteParticipants } from '@livekit/components-react';
import { Track } from 'livekit-client';
import { useEffect, useMemo, useState } from 'react';
import type { Call } from '@/entities/call';
import { useCallSession } from './call-session.tsx';

const alwaysShared = new Set([Track.Source.Microphone]);

export function useBotPrivacy(call: Call | undefined) {
  const { room } = useCallSession();
  const [showing, setShowing] = useState(false);
  const remotes = useRemoteParticipants();
  const { localParticipant, microphoneTrack, cameraTrack, isScreenShareEnabled } =
    useLocalParticipant();

  const known = useMemo(() => {
    const people = new Set<string>();
    const bots = new Set<string>(call?.bots.map(({ botId }) => botId) ?? []);
    for (const person of call?.participants ?? []) (person.bot ? bots : people).add(person.userId);
    return { people, bots };
  }, [call]);

  const remoteIdentities = remotes.map(({ identity }) => identity).join(',');
  const publications = [microphoneTrack?.trackSid, cameraTrack?.trackSid, isScreenShareEnabled]
    .map(String)
    .join(',');

  useEffect(() => {
    const identities = remoteIdentities ? remoteIdentities.split(',') : [];
    const trusted = identities.filter((identity) => known.people.has(identity));
    if (trusted.length === identities.length) {
      localParticipant.setTrackSubscriptionPermissions(true);
      return;
    }
    const shared = [...localParticipant.trackPublications.values()]
      .filter(({ source }) => showing || alwaysShared.has(source))
      .map(({ trackSid }) => trackSid);
    localParticipant.setTrackSubscriptionPermissions(false, [
      ...trusted.map((identity) => ({ participantIdentity: identity, allowAll: true })),
      ...identities
        .filter((identity) => !known.people.has(identity))
        .map((identity) => ({ participantIdentity: identity, allowedTrackSids: shared })),
    ]);
  }, [localParticipant, room, known, remoteIdentities, publications, showing]);

  const present = (call?.participants ?? []).filter(({ bot, present }) => bot && present);
  const seats = new Map(call?.bots.map((seat) => [seat.botId, seat]) ?? []);
  return {
    botsPresent: present.length > 0,
    botsListening: present.some(({ userId }) => seats.get(userId)?.listening !== false),
    showing,
    setShowing,
  };
}
