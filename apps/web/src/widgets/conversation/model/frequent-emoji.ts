import { useSyncExternalStore } from 'react';

const storageKey = 'opencompany:frequent-emoji';
const defaults = ['👍', '✅', '👀', '❤️', '😂'];
const listeners = new Set<() => void>();

function read(): Record<string, number> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    return stored && typeof stored === 'object' ? (stored as Record<string, number>) : {};
  } catch {
    return {};
  }
}

let snapshot = localStorage.getItem(storageKey) ?? '';

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function recordEmoji(emoji: string) {
  const counts = read();
  counts[emoji] = (counts[emoji] ?? 0) + 1;
  snapshot = JSON.stringify(counts);
  localStorage.setItem(storageKey, snapshot);
  for (const listener of listeners) listener();
}

function rank(stored: string, limit: number) {
  const counts = stored ? read() : {};
  const used = Object.entries(counts)
    .toSorted(([, left], [, right]) => right - left)
    .map(([emoji]) => emoji);
  return [...new Set([...used, ...defaults])].slice(0, limit);
}

export function useFrequentEmoji(limit: number) {
  const stored = useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => '',
  );
  return rank(stored, limit);
}
