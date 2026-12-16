import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import {
  ApiKey,
  CreatedApiKey,
  createApiKey,
  listApiKeys,
  revokeApiKey,
} from '../../auth/api-keys.ts';
import { name } from '../../lib/text.ts';
import { human, signedIn } from '../../orpc/base.ts';

export const apiKeys = {
  create: signedIn
    .meta(openapi({ method: 'POST', path: '/api-keys', summary: 'Create an API key' }))
    .input(z.object({ name: name(100) }))
    .output(CreatedApiKey)
    .handler(({ input, context }) => createApiKey(context.db, context.actor.id, input.name)),

  list: human
    .meta(openapi({ method: 'GET', path: '/api-keys', summary: 'List your API keys' }))
    .output(z.array(ApiKey))
    .handler(({ context }) => listApiKeys(context.db, context.actor.id)),

  revoke: human
    .meta(openapi({ method: 'DELETE', path: '/api-keys/{id}', summary: 'Revoke an API key' }))
    .input(z.object({ id: z.uuid() }))
    .handler(async ({ input, context }) => {
      if (!(await revokeApiKey(context.db, context.actor.id, input.id)))
        throw new ORPCError('NOT_FOUND');
    }),
};
