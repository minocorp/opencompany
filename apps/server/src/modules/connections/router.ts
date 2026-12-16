import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { ConnectedApp, disconnect, listConnections } from '../../auth/oauth.ts';
import { human } from '../../orpc/base.ts';

/** Apps such as Claude or ChatGPT that a person connected to their account with OAuth. */
export const connections = {
  list: human
    .meta(openapi({ method: 'GET', path: '/connections', summary: 'List the apps you connected' }))
    .output(z.array(ConnectedApp))
    .handler(({ context }) => listConnections(context.db, context.actor.id)),

  revoke: human
    .meta(openapi({ method: 'DELETE', path: '/connections/{id}', summary: 'Disconnect an app' }))
    .input(z.object({ id: z.uuid() }))
    .handler(async ({ input, context }) => {
      if (!(await disconnect(context.db, context.actor.id, input.id)))
        throw new ORPCError('NOT_FOUND');
    }),
};
