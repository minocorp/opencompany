import { useSyncExternalStore } from 'react';
import { createStore } from '@/shared/lib';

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
const pending = createStore<PendingCall[]>([]);
const cache = new Map<string, readonly PendingCall[]>();

function publish(next: PendingCall[]) {
  cache.clear();
  pending.set(next);
}

export function addPendingCall(call: PendingCall) {
  publish([...pending.get(), call]);
  window.setTimeout(() => {
    if (pending.get().some(({ id, state }) => id === call.id && state === 'working'))
      publish(
        pending.get().map((item) => (item.id === call.id ? { ...item, state: 'silent' } : item)),
      );
  }, answerWindow);
}

export function dismissPendingCall(callId: string) {
  if (pending.get().some(({ id }) => id === callId))
    publish(pending.get().filter(({ id }) => id !== callId));
}

function snapshot(place: string) {
  let found = cache.get(place);
  if (!found) {
    const matching = pending
      .get()
      .filter(({ channelId, threadId }) => `${channelId}:${threadId ?? ''}` === place);
    found = matching.length > 0 ? matching : none;
    cache.set(place, found);
  }
  return found;
}

export function usePendingCalls(channelId: string, threadId: string | null) {
  const place = `${channelId}:${threadId ?? ''}`;
  return useSyncExternalStore(pending.subscribe, () => snapshot(place));
}
