export type Peer = { clientId: number; id: string; name: string; color: string };

type AwarenessState = { user?: Omit<Peer, 'clientId'> };

export function peersFrom(states: ReadonlyMap<number, AwarenessState>, selfClientId: number) {
  const seen = new Set<string>();
  const peers: Peer[] = [];
  for (const [clientId, { user }] of states) {
    if (!user || clientId === selfClientId || seen.has(user.id)) continue;
    seen.add(user.id);
    peers.push({ clientId, ...user });
  }
  return peers;
}

const samePeer = (first: Peer, second: Peer | undefined) =>
  second !== undefined &&
  first.clientId === second.clientId &&
  first.id === second.id &&
  first.name === second.name &&
  first.color === second.color;

export const samePeers = (first: Peer[], second: Peer[]) =>
  first.length === second.length && first.every((peer, index) => samePeer(peer, second[index]));
