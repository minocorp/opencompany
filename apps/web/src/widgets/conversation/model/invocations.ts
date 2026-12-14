import { useSyncExternalStore } from 'react';

export type PendingInvocation = {
  id: string;
  channelId: string;
  threadId: string | null;
  botId: string;
  name: string;
  state: 'working' | 'offline' | 'silent';
  startedAt: Date;
};

const answerWindow = 30_000;

const none: readonly PendingInvocation[] = [];
let pending: PendingInvocation[] = [];
const cache = new Map<string, readonly PendingInvocation[]>();
const listeners = new Set<() => void>();

function publish(next: PendingInvocation[]) {
  pending = next;
  cache.clear();
  for (const listener of listeners) listener();
}

export function addInvocation(invocation: PendingInvocation) {
  publish([...pending, invocation]);
  window.setTimeout(() => {
    if (pending.some(({ id, state }) => id === invocation.id && state === 'working'))
      publish(
        pending.map((item) => (item.id === invocation.id ? { ...item, state: 'silent' } : item)),
      );
  }, answerWindow);
}

export function dismissInvocation(invocationId: string) {
  if (pending.some(({ id }) => id === invocationId))
    publish(pending.filter(({ id }) => id !== invocationId));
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

export function usePendingInvocations(channelId: string, threadId: string | null) {
  const place = `${channelId}:${threadId ?? ''}`;
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => snapshot(place),
  );
}
