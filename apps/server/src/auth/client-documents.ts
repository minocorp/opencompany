import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { BlockList, isIPv6, type LookupFunction } from 'node:net';

/**
 * Fetches an app's OAuth client metadata document (CIMD). The URL comes from whoever starts a
 * sign-in, so the server only talks to public addresses: it resolves the host, refuses private,
 * loopback and link-local ranges, and connects only to the addresses it checked.
 */
type ClientDocument = { document: unknown; maxAge: number | null };

export type FetchClientDocument = (url: string) => Promise<ClientDocument>;

const maxBytes = 10 * 1024;
const timeout = 5_000;

const blocked = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const)
  blocked.addSubnet(address, prefix, 'ipv4');
for (const [address, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const)
  blocked.addSubnet(address, prefix, 'ipv6');

/** BlockList also matches IPv4-mapped addresses such as ::ffff:10.0.0.1 against the IPv4 ranges. */
export const isPublicAddress = (address: string) =>
  !blocked.check(address, isIPv6(address) ? 'ipv6' : 'ipv4');

export const fetchClientDocument: FetchClientDocument = async (url) => {
  const target = new URL(url);
  if (target.protocol !== 'https:') throw new Error('Client documents are served over https');
  const addresses = await lookup(target.hostname.replace(/^\[|\]$/g, ''), { all: true });
  const [first] = addresses;
  if (!first || !addresses.every(({ address }) => isPublicAddress(address)))
    throw new Error('Client documents are served from public addresses');
  const pin: LookupFunction = (_hostname, options, callback) => {
    if (options.all) callback(null, addresses);
    else callback(null, first.address, first.family);
  };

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
