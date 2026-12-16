import { lookup } from 'node:dns/promises';
import { BlockList, isIPv6, type LookupFunction } from 'node:net';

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

/**
 * Resolves a host once. When every address is public, returns a lookup that answers with only
 * those addresses, so the connection can't be pointed somewhere private by a second DNS answer.
 */
export async function publicLookup(hostname: string): Promise<LookupFunction | null> {
  const addresses = await lookup(hostname.replace(/^\[|\]$/g, ''), { all: true });
  const [first] = addresses;
  if (!first || !addresses.every(({ address }) => isPublicAddress(address))) return null;
  return (_hostname, options, callback) => {
    if (options.all) callback(null, addresses);
    else callback(null, first.address, first.family);
  };
}
