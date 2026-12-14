import { useSyncExternalStore } from 'react';

const nobody: ReadonlySet<string> = new Set();
const online = new Map<string, ReadonlySet<string>>();
const listeners = new Set<() => void>();

export function setOnline(workspaceId: string, userIds: string[]) {
  online.set(workspaceId, new Set(userIds));
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useOnline(workspaceId: string) {
  return useSyncExternalStore(subscribe, () => online.get(workspaceId) ?? nobody);
}
