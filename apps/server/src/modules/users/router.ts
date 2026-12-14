import { openapi } from '@orpc/openapi';
import { Actor } from '../../auth/actor.ts';
import { authenticated } from '../../orpc/base.ts';

export const users = {
  me: authenticated
    .meta(openapi({ method: 'GET', path: '/users/me', summary: 'Get the signed-in user' }))
    .output(Actor)
    .handler(({ context }) => context.actor),
};
