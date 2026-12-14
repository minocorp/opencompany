import { ORPCError } from '@orpc/server';
import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing';

type Positioned = { id: string; position: string };

export const byPosition = (a: { position: string }, b: { position: string }) =>
  a.position < b.position ? -1 : a.position > b.position ? 1 : 0;

export function positionAmong(
  siblings: Positioned[],
  afterId: string | null | undefined,
  movingId?: string,
) {
  const others = siblings.filter(({ id }) => id !== movingId).toSorted(byPosition);
  if (afterId === undefined) return generateKeyBetween(others.at(-1)?.position ?? null, null);
  if (afterId === null) return generateKeyBetween(null, others[0]?.position ?? null);
  const index = others.findIndex(({ id }) => id === afterId);
  if (index === -1) throw new ORPCError('BAD_REQUEST', { message: 'Place it next to a sibling' });
  return generateKeyBetween(others[index]!.position, others[index + 1]?.position ?? null);
}

export function initialPositions(count: number) {
  return generateNKeysBetween(null, null, count);
}
