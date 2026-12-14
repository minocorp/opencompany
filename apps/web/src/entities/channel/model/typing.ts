import { useSyncExternalStore } from 'react';

const visibleFor = 6000;

type Typist = { userId: string; status: string | null; place: string; until: number };

export type Typing = { userId: string; status: string | null };

const nobody: readonly Typing[] = [];
let typists: Typist[] = [];
const cache = new Map<string, readonly Typing[]>();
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

export function noteTyping(
  channelId: string,
  threadId: string | null,
  userId: string,
  status: string | null,
) {
  const place = placeOf(channelId, threadId);
  update([
    ...typists.filter((typist) => typist.userId !== userId || typist.place !== place),
    { userId, status, place, until: Date.now() + visibleFor },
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
  let typing = cache.get(place);
  if (!typing) {
    const found = typists
      .filter((typist) => typist.place === place)
      .map(({ userId, status }) => ({ userId, status }));
    typing = found.length > 0 ? found : nobody;
    cache.set(place, typing);
  }
  return typing;
}

export function useTyping(channelId: string, threadId: string | null) {
  const place = placeOf(channelId, threadId);
  return useSyncExternalStore(subscribe, () => snapshot(place));
}
