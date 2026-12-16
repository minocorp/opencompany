import { useMemo } from 'react';
import { createStore } from '@/shared/lib';

const storageKey = 'opencompany:frequent-emoji';
const defaults = ['👍', '✅', '👀', '❤️', '😂'];

function parse(snapshot: string): Record<string, number> {
  try {
    const stored: unknown = JSON.parse(snapshot || '{}');
    return stored && typeof stored === 'object' ? (stored as Record<string, number>) : {};
  } catch {
    return {};
  }
}

const stored = createStore(localStorage.getItem(storageKey) ?? '');

export function recordEmoji(emoji: string) {
  const counts = parse(localStorage.getItem(storageKey) ?? '');
  counts[emoji] = (counts[emoji] ?? 0) + 1;
  const next = JSON.stringify(counts);
  localStorage.setItem(storageKey, next);
  stored.set(next);
}

export function rank(snapshot: string, limit: number) {
  const used = Object.entries(parse(snapshot))
    .toSorted(([, left], [, right]) => right - left)
    .map(([emoji]) => emoji);
  return [...new Set([...used, ...defaults])].slice(0, limit);
}

export function useFrequentEmoji(limit: number) {
  const snapshot = stored.useValue();
  return useMemo(() => rank(snapshot, limit), [snapshot, limit]);
}
