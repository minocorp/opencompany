import { ORPCError, os } from '@orpc/server';
import type {
  RequestHeadersPluginContext,
  ResponseHeadersPluginContext,
} from '@orpc/server/plugins';
import { audit, targetOf } from '../audit.ts';
import type { Actor, Grant, MemberActor } from '../auth/actor.ts';
import { connectionMay, isRead, requirementOf } from '../auth/scopes.ts';
import { secondsUntilTomorrow } from '../lib/dates.ts';
import type { Services } from '../services.ts';
import {
  claimIdempotencyKey,
  completeIdempotencyKey,
  idempotencyHeader,
  releaseIdempotencyKey,
} from './idempotency.ts';

export type Context = Services & { actor: Actor | null } & RequestHeadersPluginContext &
  ResponseHeadersPluginContext;

export const methodOf = (procedure: { '~orpc': { meta: unknown } }) =>
  (procedure['~orpc'].meta as { '~openapi'?: { method?: string } })['~openapi']?.method;

const logged = os.$context<Context>().middleware(async ({ context, path, next }) => {
  try {
    return await next();
  } catch (error) {
    if (!(error instanceof ORPCError)) {
      context.logger.error({ err: error, procedure: path.join('.') }, 'procedure failed');
    }
    throw error;
  }
});

async function meter(context: Context, grant: Grant) {
  const { usage } = context.bots;
  const wait = usage.throttle(grant.botId);
  if (wait !== null) {
    context.resHeaders?.set('retry-after', String(wait));
    throw new ORPCError('TOO_MANY_REQUESTS', {
      message: 'Slow down',
      data: { retryAfter: wait },
    });
  }
  if (
    grant.apiCallsPerDay !== null &&
    (await usage.apiCallsToday(grant.botId)) >= grant.apiCallsPerDay
  ) {
    const resetIn = secondsUntilTomorrow();
    context.resHeaders?.set('retry-after', String(resetIn));
    throw new ORPCError('TOO_MANY_REQUESTS', {
      message: 'This bot used its API calls for today',
      data: { quota: 'apiCallsPerDay', retryAfter: resetIn },
    });
  }
  usage.count(grant.botId, 'apiCalls');
}

const granted = os
  .$context<Context>()
  .middleware(async ({ context, path, procedure: called, next }, input: unknown) => {
    const grant = context.actor?.grant;
    if (!grant) return next();
    const method = methodOf(called);
    const requirement = requirementOf(path, method);
    if (requirement.kind === 'humans')
      throw new ORPCError('FORBIDDEN', { message: 'Only people can do this' });
    if (requirement.kind === 'scope' && !grant.scopes.includes(requirement.scope))
      throw new ORPCError('FORBIDDEN', {
        message: `This needs the ${requirement.scope} scope`,
        data: { scope: requirement.scope },
      });
    await meter(context, grant);
    const result = await next();
    if (!isRead(method))
      await audit(context.db, {
        workspaceId: grant.workspaceId,
        actorId: context.actor!.id,
        botId: grant.botId,
        action: path.join('.'),
        target: targetOf(input),
      });
    return result;
  });

const connected = os
  .$context<Context>()
  .middleware(({ context, path, procedure: called, next }) => {
    const connection = context.actor?.connection;
    if (connection && !connectionMay(path, methodOf(called), connection.write))
      throw new ORPCError('FORBIDDEN', {
        message: connection.write
          ? 'Connected apps can’t manage sign-in, keys or connections'
          : 'This app was connected to read only',
      });
    return next();
  });

const idempotent = os
  .$context<Context>()
  .middleware(async ({ context, path, procedure: called, next }, input: unknown) => {
    const key = context.reqHeaders?.get(idempotencyHeader);
    const actor = context.actor;
    if (!key || !actor || isRead(methodOf(called))) return next();
    if (key.length > 255)
      throw new ORPCError('BAD_REQUEST', { message: 'Idempotency-Key is too long' });
    const claim = await claimIdempotencyKey(context.db, {
      actorId: actor.id,
      key,
      procedure: path.join('.'),
      input,
    });
    if (claim.replay) {
      context.resHeaders?.set('idempotent-replayed', 'true');
      return { output: claim.output, context: {} };
    }
    try {
      const result = await next();
      await completeIdempotencyKey(context.db, actor.id, key, result.output);
      return result;
    } catch (error) {
      await releaseIdempotencyKey(context.db, actor.id, key);
      throw error;
    }
  });

export const procedure = os
  .$context<Context>()
  .use(logged)
  .use(granted)
  .use(connected)
  .use(idempotent);

export function requireBotActor(actor: { kind: string }, message: string) {
  if (actor.kind !== 'bot') throw new ORPCError('FORBIDDEN', { message });
}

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

/** For managing sign-in and keys: a person signed in with a session, not an API key or app. */
export const signedIn = human.use(({ context, next }) => {
  const { sessionId } = context.actor;
  if (!sessionId) throw new ORPCError('FORBIDDEN', { message: 'Sign in to do this' });
  return next({ context: { actor: { ...context.actor, sessionId } } });
});
