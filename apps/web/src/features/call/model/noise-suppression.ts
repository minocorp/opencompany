import {
  ConnectionState,
  RoomEvent,
  Track,
  type LocalTrackPublication,
  type Room,
} from 'livekit-client';
import { toast } from 'sonner';
import { devicePreference } from '@/entities/call';
import { createNoiseFilter, noiseFilterName, noiseFilterSupported } from '../lib/noise-filter.ts';

/** Puts the filter on the published microphone or takes it off, whichever the preference asks. */
async function apply(room: Room) {
  const microphone = room.localParticipant.getTrackPublication(Track.Source.Microphone)?.audioTrack;
  if (!microphone) return;
  const wanted = noiseFilterSupported && devicePreference.get().noiseSuppression;
  const filtering = microphone.getProcessor()?.name === noiseFilterName;
  if (wanted && !filtering) await microphone.setProcessor(createNoiseFilter());
  if (!wanted && filtering) await microphone.stopProcessor();
}

/**
 * Keeps noise suppression on the microphone in step with the preference: the filter goes on each
 * time the microphone is published, and on or off the moment the preference changes, mid-call
 * included. The browser's own noise suppression stays on underneath: turning it off under the
 * filter measured no better, and it still helps when the filter can't start.
 */
export function followNoiseSuppression(room: Room) {
  // One change at a time, each reading the preference as it starts, so quick toggles end on the last.
  let queue = Promise.resolve();
  const sync = () => {
    queue = queue
      .then(() => apply(room))
      .catch(() => {
        // Hung up while the filter was starting: nothing to tell.
        if (room.state === ConnectionState.Connected) toast.error('Noise suppression didn’t start');
      });
  };

  let wanted = devicePreference.get().noiseSuppression;
  const unsubscribe = devicePreference.subscribe(() => {
    const next = devicePreference.get().noiseSuppression;
    if (next === wanted) return;
    wanted = next;
    sync();
  });
  const onPublished = (publication: LocalTrackPublication) => {
    if (publication.source === Track.Source.Microphone) sync();
  };
  room.on(RoomEvent.LocalTrackPublished, onPublished);

  return () => {
    unsubscribe();
    room.off(RoomEvent.LocalTrackPublished, onPublished);
  };
}
