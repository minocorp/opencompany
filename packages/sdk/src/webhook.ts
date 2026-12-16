import type { CallFrame, EventFrame } from '@opencompany/protocol/gateway';
import { createClient, type ClientOptions } from './client.ts';
import {
  answerDeferred,
  logError,
  runCall,
  runEvent,
  type ErrorReporter,
  type Handlers,
} from './handlers.ts';

export type WebhookOptions = Handlers & {
  secret: string;
  connection: ClientOptions;
  tolerance?: number;
  waitUntil?: (work: Promise<unknown>) => void;
  onError?: ErrorReporter;
};

const encoder = new TextEncoder();

async function sign(secret: string, payload: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(payload)));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function equal(left: string, right: string) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++)
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
}

export async function verifyWebhook(request: Request, secret: string, tolerance = 300) {
  const header = request.headers.get('opencompany-signature') ?? '';
  const parts = Object.fromEntries(
    header.split(',').map((part) => part.split('=') as [string, string]),
  );
  const timestamp = Number(parts.t);
  const body = await request.text();
  if (!parts.v1 || !Number.isFinite(timestamp)) return null;
  if (Math.abs(Date.now() / 1000 - timestamp) > tolerance) return null;
  return equal(await sign(secret, `${timestamp}.${body}`), parts.v1) ? body : null;
}

export async function handleWebhook(request: Request, options: WebhookOptions): Promise<Response> {
  const body = await verifyWebhook(request, options.secret, options.tolerance);
  if (body === null) return new Response('Bad signature', { status: 401 });
  const frame = JSON.parse(body) as EventFrame | CallFrame;
  const report = options.onError ?? logError;
  const signal = AbortSignal.timeout(frame.op === 'call' ? 15 * 60_000 : 10_000);
  if (frame.op === 'event') {
    try {
      await runEvent(options, frame, signal);
      return new Response(null, { status: 204 });
    } catch (error) {
      report(error, { id: frame.id, type: frame.type });
      return new Response('The bot failed to handle the event', { status: 500 });
    }
  }
  const outcome = await runCall(options, frame, signal);
  if (!outcome.deferred) return Response.json({ result: outcome.result });
  const work = answerDeferred(createClient(options.connection), frame.id, outcome.done).catch(
    (error: unknown) => report(error, { id: frame.id, type: frame.type }),
  );
  options.waitUntil?.(work);
  return Response.json({ defer: true });
}
