import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { publicLookup } from '../lib/addresses.ts';
import type { Post } from './shared.ts';

export type EventUrls = 'public' | 'any';

const maxResponseBytes = 1024 * 1024;

const bodiless = new Set([204, 205, 304]);

function beforeAbort<Value>(work: Promise<Value>, signal: AbortSignal) {
  return new Promise<Value>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    void work.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

function responseOf(status: number | undefined, chunks: Buffer[]) {
  if (!status || status < 200 || status > 599)
    throw new Error(`The event URL answered with status ${status ?? 'none'}`);
  const body = bodiless.has(status) ? null : Buffer.concat(chunks).toString('utf8');
  return new Response(body, { status });
}

/** Resolves the URL's host first and connects only to the public addresses it checked. */
const postPublicly =
  (resolveHost: typeof publicLookup): Post =>
  async (url, init) => {
    const target = new URL(url);
    const lookup = await beforeAbort(resolveHost(target.hostname), init.signal);
    if (!lookup) throw new Error('Event URLs must resolve to public addresses');
    const request = target.protocol === 'https:' ? httpsRequest : httpRequest;
    return new Promise((resolve, reject) => {
      const outgoing = request(
        target,
        { method: init.method, headers: init.headers, signal: init.signal, lookup },
        (response) => {
          const chunks: Buffer[] = [];
          let size = 0;
          response.on('data', (chunk: Buffer) => {
            size += chunk.length;
            if (size > maxResponseBytes) outgoing.destroy(new Error('The response is too large'));
            else chunks.push(chunk);
          });
          response.on('end', () => {
            try {
              resolve(responseOf(response.statusCode, chunks));
            } catch (error) {
              reject(error);
            }
          });
          response.on('error', reject);
        },
      );
      outgoing.on('error', reject);
      outgoing.end(init.body);
    });
  };

export const postTo = (eventUrls: EventUrls, resolveHost = publicLookup): Post =>
  eventUrls === 'any' ? fetch : postPublicly(resolveHost);
