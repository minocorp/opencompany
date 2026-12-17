const key = 'opencompany:call-devices';

type DevicePreference = {
  microphone: boolean;
  camera: boolean;
  /** The microphone, camera and speaker picked on this device, by kind. */
  deviceIds: Partial<Record<MediaDeviceKind, string>>;
};

const fallback: DevicePreference = { microphone: true, camera: false, deviceIds: {} };

export const devicePreference = {
  get(): DevicePreference {
    try {
      const stored = JSON.parse(
        localStorage.getItem(key) ?? 'null',
      ) as Partial<DevicePreference> | null;
      return { ...fallback, ...stored };
    } catch {
      return fallback;
    }
  },
  set(change: Partial<DevicePreference>) {
    localStorage.setItem(key, JSON.stringify({ ...devicePreference.get(), ...change }));
  },
  choose(kind: MediaDeviceKind, deviceId: string) {
    devicePreference.set({ deviceIds: { ...devicePreference.get().deviceIds, [kind]: deviceId } });
  },
};
