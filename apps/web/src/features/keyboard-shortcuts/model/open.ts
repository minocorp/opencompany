import { useSyncExternalStore } from 'react';

let open = false;
const listeners = new Set<() => void>();

export function setShortcutsOpen(next: boolean) {
  open = next;
  for (const listener of listeners) listener();
}

export const openShortcuts = () => setShortcutsOpen(true);

export const useShortcutsOpen = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => open,
    () => false,
  );
