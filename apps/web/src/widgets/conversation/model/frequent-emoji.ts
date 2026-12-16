import { createStore } from '@/shared/lib';

const storageKey = 'opencompany:frequent-emoji';
const defaults = ['👍', '✅', '👀', '❤️', '😂'];

function read(): Record<string, number> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    return stored && typeof stored === 'object' ? (stored as Record<string, number>) : {};
  } catch {
    return {};
  }
}

const stored = createStore(localStorage.getItem(storageKey) ?? '');

export function recordEmoji(emoji: string) {
  const counts = read();
  counts[emoji] = (counts[emoji] ?? 0) + 1;
  const next = JSON.stringify(counts);
  localStorage.setItem(storageKey, next);
  stored.set(next);
}

function rank(snapshot: string, limit: number) {
  const counts = snapshot ? read() : {};
  const used = Object.entries(counts)
    .toSorted(([, left], [, right]) => right - left)
    .map(([emoji]) => emoji);
  return [...new Set([...used, ...defaults])].slice(0, limit);
}

export function useFrequentEmoji(limit: number) {
  return rank(stored.useValue(), limit);
}
