const key = 'opencompany:call-devices';

type DevicePreference = { microphone: boolean; camera: boolean };

const fallback: DevicePreference = { microphone: true, camera: false };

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
};
