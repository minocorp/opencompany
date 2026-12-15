import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app } from 'electron';

type Bounds = { x: number; y: number; width: number; height: number };

export type Settings = {
  /** Kept as a list so more servers can come later; the app uses `current`. */
  servers: { url: string }[];
  current: number;
  notifications: boolean;
  closeToTray: boolean;
  window: (Bounds & { maximized: boolean }) | null;
};

const defaults: Settings = {
  servers: [],
  current: 0,
  notifications: true,
  closeToTray: true,
  window: null,
};

const file = () => join(app.getPath('userData'), 'settings.json');

function load(): Settings {
  try {
    return { ...defaults, ...(JSON.parse(readFileSync(file(), 'utf8')) as Partial<Settings>) };
  } catch {
    return { ...defaults };
  }
}

let settings: Settings | undefined;

export const store = {
  get(): Settings {
    settings ??= load();
    return settings;
  },
  set(change: Partial<Settings>) {
    settings = { ...store.get(), ...change };
    const temporary = `${file()}.tmp`;
    writeFileSync(temporary, JSON.stringify(settings, null, 2));
    renameSync(temporary, file());
  },
  server(): string | null {
    const { servers, current } = store.get();
    return servers[current]?.url ?? null;
  },
  setServer(url: string) {
    store.set({ servers: [{ url }], current: 0 });
  },
};
