import { beforeEach, expect, test, vi } from 'vite-plus/test';

const { subscribe } = vi.hoisted(() => ({ subscribe: vi.fn() }));

vi.mock('@/shared/api', () => ({
  client: { events: { subscribe } },
  errorCode: () => undefined,
}));
vi.mock('@/shared/lib', () => ({ backoff: () => 0, wait: async () => undefined }));

const { follow } = await import('./follow.ts');

beforeEach(() => {
  subscribe.mockReset();
});

async function run(...connections: object[][]) {
  const controller = new AbortController();
  subscribe.mockImplementation(async () => {
    const items = connections.shift();
    if (!items) {
      controller.abort();
      throw new Error('closed');
    }
    return (async function* () {
      yield* items;
    })();
  });
  const onResync = vi.fn();
  await follow({
    workspaceId: 'workspace',
    signal: controller.signal,
    onEvent: () => undefined,
    onSignal: () => undefined,
    onResync,
    onLost: () => undefined,
  });
  return onResync.mock.calls.length;
}

const presence = { type: 'presence', online: [] };

test('refetches on the first connection, since events may have been missed before it', async () => {
  expect(await run([presence])).toBe(1);
});

test('refetches only once the server has started following', async () => {
  expect(await run([])).toBe(0);
});

test('refetches again after reconnecting with nothing to resume from', async () => {
  expect(await run([presence], [presence])).toBe(2);
});

test('resumes from the last event instead of refetching', async () => {
  expect(await run([presence, { seq: 7, type: 'message.created' }], [presence])).toBe(1);
  expect(subscribe.mock.calls[1]?.[0]).toEqual({ workspaceId: 'workspace', after: 7 });
});
