import { afterEach, expect, test, vi } from 'vite-plus/test';
import { pendingSave } from './pending-save.ts';

afterEach(() => vi.useRealTimers());

test('saves the latest edit once after the delay', () => {
  vi.useFakeTimers();
  const saves: string[] = [];
  const pending = pendingSave(800);
  pending.schedule(() => saves.push('first'));
  pending.schedule(() => saves.push('second'));
  vi.advanceTimersByTime(800);
  expect(saves).toEqual(['second']);
});

test('saves a waiting edit right away when flushed, as on unmount', () => {
  vi.useFakeTimers();
  const saves: string[] = [];
  const pending = pendingSave(800);
  pending.schedule(() => saves.push('typed'));
  pending.flush();
  vi.advanceTimersByTime(800);
  pending.flush();
  expect(saves).toEqual(['typed']);
});

test('drops a waiting edit once it is saved another way', () => {
  vi.useFakeTimers();
  const saves: string[] = [];
  const pending = pendingSave(800);
  pending.schedule(() => saves.push('typed'));
  pending.cancel();
  pending.flush();
  vi.advanceTimersByTime(800);
  expect(saves).toEqual([]);
});
