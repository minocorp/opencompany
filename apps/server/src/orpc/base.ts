import { ORPCError, os } from '@orpc/server';
import type { Actor } from '../auth/actor.ts';
import type { Services } from '../services.ts';

export type Context = Services & { actor: Actor | null };

export const procedure = os.$context<Context>();

export const authed = procedure.use(({ context, next }) => {
  if (!context.actor) throw new ORPCError('UNAUTHORIZED');
  return next({ context: { actor: context.actor } });
});

export const human = authed.use(({ context, next }) => {
  if (context.actor.kind !== 'human')
    throw new ORPCError('FORBIDDEN', { message: 'Only humans can do this' });
  return next();
});
