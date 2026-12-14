import { closeCodes, protocolVersion } from '@opencompany/protocol/gateway';
import { createClient, type ClientOptions } from './client.ts';
import {
  answerDeferred,
  runCall,
  runEvent,
  type CallFrame,
  type EventFrame,
  type Handlers,
} from './handlers.ts';

export type ServeOptions = Handlers & {
  concurrency?: number;
  types?: string[];
  signal?: AbortSignal;
  onError?: (error: unknown, context: { id?: string; type?: string }) => void;
  onStatus?: (status: 'connecting' | 'ready' | 'reconnecting' | 'closed', detail?: string) => void;
};

export class GatewayClosed extends Error {
  readonly code: number;

  constructor(code: number, reason: string) {
    super(reason || `The gateway closed the connection (${code})`);
    this.code = code;
  }
}

const final = new Set<number>([
  closeCodes.unauthorized,
  closeCodes.removed,
  closeCodes.unsupportedVersion,
]);

const extendEvery = 20_000;

type ServerFrame =
  | { op: 'hello'; connectionId: string }
  | ({ op: 'event' } & EventFrame)
  | ({ op: 'call' } & CallFrame)
  | { op: 'cancel'; id: string; runId: string }
  | { op: 'error'; message: string };

function gatewayUrl(options: ClientOptions) {
  const url = new URL('/gateway', options.url);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.searchParams.set('v', String(protocolVersion));
  return url;
}

export async function serve(connection: ClientOptions, options: ServeOptions): Promise<void> {
  const client = createClient(connection);
  const report =
    options.onError ?? ((error, context) => console.error('opencompany bot', context, error));
  const status = options.onStatus ?? (() => {});
  let attempt = 0;
  let lastClose: string | undefined;

  for (;;) {
    if (options.signal?.aborted) return status('closed');
    if (attempt === 0) status('connecting');
    else status('reconnecting', lastClose);
    const closed = await connect();
    lastClose = `closed ${closed.code}${closed.reason ? `: ${closed.reason}` : ''}`;
    if (options.signal?.aborted) return status('closed');
    if (final.has(closed.code)) {
      status('closed', closed.reason);
      throw new GatewayClosed(closed.code, closed.reason);
    }
    if (closed.ready) attempt = 0;
    attempt += 1;
    const base = closed.code === closeCodes.tooManyConnections ? 30_000 : 1_000;
    const delay = Math.min(base * 2 ** (attempt - 1), 60_000) * (0.5 + Math.random() / 2);
    await new Promise((resolve) => setTimeout(resolve, delay));
  }

  function connect() {
    return new Promise<{ code: number; reason: string; ready: boolean }>((resolve) => {
      const socket = new WebSocket(gatewayUrl(connection), [
        'opencompany.v1',
        `bearer.${connection.token}`,
      ]);
      const work = new Map<string, AbortController>();
      let ready = false;
      const send = (frame: Record<string, unknown>) => {
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(frame));
      };
      const leaseTimer = setInterval(() => {
        for (const id of work.keys()) if (!id.startsWith('call:')) send({ op: 'extend', id });
      }, extendEvery);
      const stop = () => {
        if (work.size === 0) socket.close(1000, 'Bot is stopping');
      };
      options.signal?.addEventListener('abort', stop, { once: true });

      socket.addEventListener('message', (message) => {
        const frame = JSON.parse(String(message.data)) as ServerFrame;
        switch (frame.op) {
          case 'hello':
            ready = true;
            status('ready', frame.connectionId);
            send({
              op: 'start',
              maxInFlight: options.concurrency ?? 8,
              ...(options.types && { types: options.types }),
            });
            return;
          case 'event':
            return void handleEvent(frame);
          case 'call':
            return void handleCall(frame);
          case 'cancel':
            work.get(frame.id)?.abort(new Error('The run was stopped'));
            work.get(`call:${frame.id}`)?.abort(new Error('The run was stopped'));
            return;
          case 'error':
            return report(new Error(frame.message), {});
        }
      });

      socket.addEventListener('close', (event) => {
        clearInterval(leaseTimer);
        options.signal?.removeEventListener('abort', stop);
        for (const controller of work.values())
          controller.abort(new Error('The connection closed'));
        resolve({ code: event.code, reason: event.reason, ready });
      });

      async function handleEvent(frame: EventFrame) {
        const controller = new AbortController();
        work.set(frame.id, controller);
        try {
          await runEvent(options, frame, controller.signal);
          send({ op: 'ack', id: frame.id });
        } catch (error) {
          report(error, { id: frame.id, type: frame.type });
          send({ op: 'nack', id: frame.id, retry: !controller.signal.aborted });
        } finally {
          work.delete(frame.id);
          if (options.signal?.aborted) stop();
        }
      }

      async function handleCall(frame: CallFrame) {
        const key = `call:${frame.id}`;
        const controller = new AbortController();
        work.set(key, controller);
        try {
          const outcome = await runCall(options, frame, connection, controller.signal);
          if (!outcome.deferred) {
            send({ op: 'respond', id: frame.id, result: outcome.result });
            return;
          }
          send({ op: 'defer', id: frame.id });
          await answerDeferred(client, frame.id, outcome.done);
        } catch (error) {
          report(error, { id: frame.id, type: frame.type });
        } finally {
          work.delete(key);
          if (options.signal?.aborted) stop();
        }
      }
    });
  }
}
