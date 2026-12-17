import { EventEmitter } from 'node:events';
import { expect, test, vi } from 'vite-plus/test';

const { preference, subscribers } = vi.hoisted(() => ({
  preference: { noiseSuppression: true },
  subscribers: new Set<() => void>(),
}));

vi.mock('@/entities/call', () => ({
  devicePreference: {
    get: () => preference,
    subscribe: (listener: () => void) => {
      subscribers.add(listener);
      return () => subscribers.delete(listener);
    },
  },
}));
vi.mock('../lib/noise-filter.ts', () => ({
  noiseFilterName: 'noise-filter',
  noiseFilterSupported: true,
  createNoiseFilter: () => ({ name: 'noise-filter' }),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

const { ConnectionState, RoomEvent, Track } = await import('livekit-client');
const { followNoiseSuppression } = await import('./noise-suppression.ts');

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

function setPreference(noiseSuppression: boolean) {
  preference.noiseSuppression = noiseSuppression;
  for (const listener of subscribers) listener();
}

/** A microphone whose processor takes a moment to start, like the real one. */
function fakeMicrophone() {
  let processor: { name: string } | undefined;
  return {
    getProcessor: () => processor,
    setProcessor: vi.fn(async (next: { name: string }) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      processor = next;
    }),
    stopProcessor: vi.fn(async () => {
      processor = undefined;
    }),
  };
}

function fakeRoom() {
  const room = Object.assign(new EventEmitter(), {
    state: ConnectionState.Connected,
    microphone: undefined as ReturnType<typeof fakeMicrophone> | undefined,
    localParticipant: {
      getTrackPublication: (source: string) =>
        source === Track.Source.Microphone && room.microphone
          ? { audioTrack: room.microphone }
          : undefined,
    },
  });
  const publish = (source: string) => {
    if (source === Track.Source.Microphone) room.microphone = fakeMicrophone();
    room.emit(RoomEvent.LocalTrackPublished, { source });
  };
  const unfollow = followNoiseSuppression(
    room as unknown as Parameters<typeof followNoiseSuppression>[0],
  );
  return { room, publish, unfollow };
}

test('filters the microphone as soon as it is published', async () => {
  setPreference(true);
  const { room, publish, unfollow } = fakeRoom();
  publish(Track.Source.Microphone);
  await settle();
  expect(room.microphone?.getProcessor()?.name).toBe('noise-filter');
  unfollow();
});

test('leaves the microphone alone when the preference is off', async () => {
  setPreference(false);
  const { room, publish, unfollow } = fakeRoom();
  publish(Track.Source.Microphone);
  await settle();
  expect(room.microphone?.setProcessor).not.toHaveBeenCalled();
  unfollow();
});

test('turns the filter off and on again mid-call', async () => {
  setPreference(true);
  const { room, publish, unfollow } = fakeRoom();
  publish(Track.Source.Microphone);
  await settle();
  setPreference(false);
  await settle();
  expect(room.microphone?.getProcessor()).toBeUndefined();
  setPreference(true);
  await settle();
  expect(room.microphone?.getProcessor()?.name).toBe('noise-filter');
  unfollow();
});

test('quick toggles end on the last choice', async () => {
  setPreference(false);
  const { room, publish, unfollow } = fakeRoom();
  publish(Track.Source.Microphone);
  await settle();
  setPreference(true);
  setPreference(false);
  setPreference(true);
  setPreference(false);
  await settle();
  expect(room.microphone?.getProcessor()).toBeUndefined();
  unfollow();
});

test('ignores other tracks, such as the audio of a shared screen', async () => {
  setPreference(true);
  const { room, publish, unfollow } = fakeRoom();
  publish(Track.Source.ScreenShareAudio);
  await settle();
  expect(room.microphone).toBeUndefined();
  unfollow();
});

test('stops following once the call provider goes away', async () => {
  setPreference(true);
  const { room, publish, unfollow } = fakeRoom();
  unfollow();
  publish(Track.Source.Microphone);
  await settle();
  expect(room.microphone?.setProcessor).not.toHaveBeenCalled();
});
