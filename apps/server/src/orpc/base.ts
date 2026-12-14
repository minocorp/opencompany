import { ORPCError, os } from '@orpc/server';
import type { Actor, MemberActor } from '../auth/actor.ts';
import type { Services } from '../services.ts';

export type Context = Services & { actor: Actor | null };

export const procedure = os.$context<Context>().use(async ({ context, path, next }) => {
  try {
    return await next();
  } catch (error) {
    if (!(error instanceof ORPCError)) {
      context.logger.error({ err: error, procedure: path.join('.') }, 'procedure failed');
    }
    throw error;
  }
});

export const attendee = procedure.use(({ context, next }) => {
  if (!context.actor) throw new ORPCError('UNAUTHORIZED');
  return next({ context: { actor: context.actor } });
});

export const authenticated = procedure.use(({ context, next }) => {
  const { actor } = context;
  if (!actor || actor.kind === 'guest') throw new ORPCError('UNAUTHORIZED');
  return next({ context: { actor: actor as MemberActor } });
});

export const human = authenticated.use(({ context, next }) => {
  if (context.actor.kind !== 'human')
    throw new ORPCError('FORBIDDEN', { message: 'Only humans can do this' });
  return next();
});
