import { createStore } from '@/shared/lib';

const key = 'opencompany:call-devices';

type DevicePreference = {
  microphone: boolean;
  camera: boolean;
  /** Filter background noise out of the microphone before others hear it. */
  noiseSuppression: boolean;
  /** The microphone, camera and speaker picked on this device, by kind. */
  deviceIds: Partial<Record<MediaDeviceKind, string>>;
};

const fallback: DevicePreference = {
  microphone: true,
  camera: false,
  noiseSuppression: true,
  deviceIds: {},
};

function read(): DevicePreference {
  try {
    const stored = JSON.parse(
      localStorage.getItem(key) ?? 'null',
    ) as Partial<DevicePreference> | null;
    return { ...fallback, ...stored };
  } catch {
    return fallback;
  }
}

const store = createStore(read());

// Settings changed in another tab apply here too.
globalThis.addEventListener?.('storage', (event) => {
  if (event.key === key) store.set(read());
});

/** How calls start and sound on this device. A change reaches every screen and the call at once. */
export const devicePreference = {
  get: store.get,
  subscribe: store.subscribe,
  set(change: Partial<DevicePreference>) {
    const next = { ...store.get(), ...change };
    localStorage.setItem(key, JSON.stringify(next));
    store.set(next);
  },
  choose(kind: MediaDeviceKind, deviceId: string) {
    devicePreference.set({ deviceIds: { ...store.get().deviceIds, [kind]: deviceId } });
  },
};

/** The device preference in a component, which renders again when it changes. */
export const useDevicePreference = store.useValue;
