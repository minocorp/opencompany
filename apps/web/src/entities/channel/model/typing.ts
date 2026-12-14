import { useSyncExternalStore } from 'react';

const visibleFor = 6000;

type Typist = { userId: string; place: string; until: number };

const nobody: readonly string[] = [];
let typists: Typist[] = [];
const cache = new Map<string, readonly string[]>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;

const placeOf = (channelId: string, threadId: string | null) => `${channelId}:${threadId ?? ''}`;

function update(next: Typist[]) {
  typists = next;
  cache.clear();
  clearTimeout(timer);
  const soonest = Math.min(...typists.map(({ until }) => until));
  if (Number.isFinite(soonest)) {
    timer = setTimeout(
      () => update(typists.filter(({ until }) => until > Date.now())),
      soonest - Date.now(),
    );
  }
  for (const listener of listeners) listener();
}

export function noteTyping(channelId: string, threadId: string | null, userId: string) {
  const place = placeOf(channelId, threadId);
  update([
    ...typists.filter((typist) => typist.userId !== userId || typist.place !== place),
    { userId, place, until: Date.now() + visibleFor },
  ]);
}

export function stopTyping(channelId: string, threadId: string | null, userId: string) {
  const place = placeOf(channelId, threadId);
  if (typists.some((typist) => typist.userId === userId && typist.place === place))
    update(typists.filter((typist) => typist.userId !== userId || typist.place !== place));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function snapshot(place: string) {
  let userIds = cache.get(place);
  if (!userIds) {
    const found = typists.filter((typist) => typist.place === place).map(({ userId }) => userId);
    userIds = found.length > 0 ? found : nobody;
    cache.set(place, userIds);
  }
  return userIds;
}

export function useTyping(channelId: string, threadId: string | null) {
  const place = placeOf(channelId, threadId);
  return useSyncExternalStore(subscribe, () => snapshot(place));
}
