import { useSyncExternalStore } from 'react';

export type PendingCall = {
  id: string;
  channelId: string;
  threadId: string | null;
  botId: string;
  tool: string;
  state: 'working' | 'offline' | 'silent';
  startedAt: Date;
};

const answerWindow = 15 * 60_000;

const none: readonly PendingCall[] = [];
let pending: PendingCall[] = [];
const cache = new Map<string, readonly PendingCall[]>();
const listeners = new Set<() => void>();

function publish(next: PendingCall[]) {
  pending = next;
  cache.clear();
  for (const listener of listeners) listener();
}

export function addPendingCall(call: PendingCall) {
  publish([...pending, call]);
  window.setTimeout(() => {
    if (pending.some(({ id, state }) => id === call.id && state === 'working'))
      publish(pending.map((item) => (item.id === call.id ? { ...item, state: 'silent' } : item)));
  }, answerWindow);
}

export function dismissPendingCall(callId: string) {
  if (pending.some(({ id }) => id === callId)) publish(pending.filter(({ id }) => id !== callId));
}

function snapshot(place: string) {
  let found = cache.get(place);
  if (!found) {
    const matching = pending.filter(
      ({ channelId, threadId }) => `${channelId}:${threadId ?? ''}` === place,
    );
    found = matching.length > 0 ? matching : none;
    cache.set(place, found);
  }
  return found;
}

export function usePendingCalls(channelId: string, threadId: string | null) {
  const place = `${channelId}:${threadId ?? ''}`;
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => snapshot(place),
  );
}
