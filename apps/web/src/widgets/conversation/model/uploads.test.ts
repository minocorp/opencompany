import { expect, test, vi } from 'vite-plus/test';

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/shared/api', () => ({
  client: {},
  errorMessage: (error: unknown) => String(error),
}));
vi.mock('@/shared/lib', async () => ({
  ...(await import('../../../shared/lib/store.ts')),
  ...(await import('../../../shared/lib/uuid.ts')),
}));

const { uploadQueue } = await import('./uploads.ts');

const files = (count: number) =>
  Array.from({ length: count }, (_, index) => new File(['x'], `${index}.txt`));
const never = () => new Promise<never>(() => undefined);

test('two quick adds never go past the limit', () => {
  const queue = uploadQueue();
  queue.add(files(6), never);
  queue.add(files(6), never);
  expect(queue.store.get()).toHaveLength(10);
});

test('removing or clearing an upload stops it', () => {
  const signals: AbortSignal[] = [];
  const queue = uploadQueue();
  queue.add(files(3), (_, signal) => {
    signals.push(signal);
    return never();
  });
  queue.remove(queue.store.get()[0]!.key);
  expect(signals.map((signal) => signal.aborted)).toEqual([true, false, false]);
  queue.clear();
  expect(signals.every((signal) => signal.aborted)).toBe(true);
  expect(queue.store.get()).toEqual([]);
});
