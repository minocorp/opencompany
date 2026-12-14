import { randomUUID } from 'node:crypto';
import type { Client } from './client.ts';
import { toEvent, type Event, type KnownType } from './events.ts';
import type { EventContext } from './handlers.ts';
import type { ToolCall, ToolContext } from './tools.ts';

type DataOf<Type extends KnownType> = Extract<Event, { type: Type }>['data'];

export function fakeEvent<Type extends KnownType>(
  type: Type,
  data: DataOf<Type>,
  overrides: Partial<Pick<Event, 'actor' | 'run' | 'seq'>> = {},
): { event: Extract<Event, { type: Type }>; context: EventContext } {
  const id = randomUUID();
  const event = toEvent({
    id,
    seq: null,
    type,
    createdAt: new Date().toISOString(),
    actor: null,
    run: null,
    data,
    ...overrides,
  }) as Extract<Event, { type: Type }>;
  return {
    event,
    context: {
      signal: new AbortController().signal,
      run: overrides.run ?? null,
      idempotencyKey: (label) => `${id}:${label}`,
    },
  };
}

export function fakeCall<Arguments = Record<string, unknown>>(
  tool: string,
  input: Arguments,
  overrides: Partial<Omit<ToolCall<Arguments>, 'defer' | 'arguments' | 'tool'>> & {
    context?: ToolContext;
  } = {},
): ToolCall<Arguments> & { deferred: boolean } {
  const call = {
    id: randomUUID(),
    tool,
    surface: 'slash' as const,
    arguments: input,
    context: {},
    user: { id: randomUUID(), name: 'Tester', kind: 'human' },
    run: null,
    expiresAt: new Date(Date.now() + 3000),
    signal: new AbortController().signal,
    client: null,
    deferred: false,
    async defer() {
      call.deferred = true;
    },
    ...overrides,
  };
  return call;
}

export type RecordedCall = { path: string[]; input: unknown; options: unknown };

export function fakeClient(responses: Record<string, (input: any) => unknown> = {}): {
  client: Client;
  calls: RecordedCall[];
} {
  const calls: RecordedCall[] = [];
  const proxy = (path: string[]): unknown =>
    new Proxy(() => {}, {
      get: (_target, key) =>
        typeof key === 'string' && key !== 'then' ? proxy([...path, key]) : undefined,
      apply: async (_target, _self, [input, options]) => {
        calls.push({ path, input, options });
        const respond = responses[path.join('.')];
        return respond ? respond(input) : undefined;
      },
    });
  return { client: proxy([]) as Client, calls };
}
