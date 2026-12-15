import { powerMonitor } from 'electron';

const idleSeconds = 10 * 60;
const checkEvery = 15_000;

let away = false;
const listeners = new Set<(away: boolean) => void>();

function set(now: boolean) {
  if (now === away) return;
  away = now;
  for (const listener of listeners) listener(away);
}

function check() {
  const state = powerMonitor.getSystemIdleState(idleSeconds);
  set(state === 'idle' || state === 'locked');
}

/** Away after ten minutes without input, or while the screen is locked or the computer sleeps. */
export function watchAway() {
  setInterval(check, checkEvery).unref();
  powerMonitor.on('lock-screen', () => set(true));
  powerMonitor.on('suspend', () => set(true));
  powerMonitor.on('unlock-screen', check);
  powerMonitor.on('resume', check);
}

export const isAway = () => away;

export function onAway(listener: (away: boolean) => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
