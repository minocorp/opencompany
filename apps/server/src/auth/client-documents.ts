import { request } from 'node:https';
import { publicLookup } from '../lib/addresses.ts';

/**
 * Fetches an app's OAuth client metadata document (CIMD). The URL comes from whoever starts a
 * sign-in, so the server only talks to public addresses: it resolves the host, refuses private,
 * loopback and link-local ranges, and connects only to the addresses it checked.
 */
type ClientDocument = { document: unknown; maxAge: number | null };

export type FetchClientDocument = (url: string) => Promise<ClientDocument>;

const maxBytes = 10 * 1024;
const timeout = 5_000;

export const fetchClientDocument: FetchClientDocument = async (url) => {
  const target = new URL(url);
  if (target.protocol !== 'https:') throw new Error('Client documents are served over https');
  const pin = await publicLookup(target.hostname);
  if (!pin) throw new Error('Client documents are served from public addresses');

  return new Promise((resolve, reject) => {
    const outgoing = request(
      target,
      { headers: { accept: 'application/json' }, lookup: pin },
      (response) => {
        if (response.statusCode !== 200) {
          response.resume();
          reject(new Error(`The client document answered ${response.statusCode}`));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        response.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) outgoing.destroy(new Error('The client document is too large'));
          else chunks.push(chunk);
        });
        response.on('end', () => {
          try {
            resolve({
              document: JSON.parse(Buffer.concat(chunks).toString('utf8')),
              maxAge: maxAgeOf(response.headers['cache-control']),
            });
          } catch (error) {
            reject(error);
          }
        });
        response.on('error', reject);
      },
    );
    const timer = setTimeout(
      () => outgoing.destroy(new Error('The client document timed out')),
      timeout,
    );
    outgoing.on('close', () => clearTimeout(timer));
    outgoing.on('error', reject);
    outgoing.end();
  });
};

function maxAgeOf(header: string | undefined) {
  if (!header) return null;
  if (/no-store|no-cache/.test(header)) return 0;
  const seconds = /max-age=(\d+)/.exec(header)?.[1];
  return seconds === undefined ? null : Number(seconds);
}
