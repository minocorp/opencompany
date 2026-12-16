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
import { audit } from '../../audit.ts';
import { authenticated } from '../../orpc/base.ts';
import { requireManagedBot } from './access.ts';
import { BotId } from './model.ts';

export const keys = {
  create: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/bots/{botId}/keys',
        summary: 'Create an API key for a bot',
      }),
    )
    .input(BotId.extend({ name: z.string().trim().min(1).max(100) }))
    .output(CreatedApiKey)
    .handler(async ({ input, context }) => {
      const workspaceId = await requireManagedBot(context.db, input.botId, context.actor.id);
      const key = await createApiKey(context.db, input.botId, input.name);
      await audit(context.db, {
        workspaceId,
        actorId: context.actor.id,
        botId: input.botId,
        action: 'bots.keys.created',
        target: { keyId: key.id },
      });
      return key;
    }),

  list: authenticated
    .meta(openapi({ method: 'GET', path: '/bots/{botId}/keys', summary: "List a bot's API keys" }))
    .input(BotId)
    .output(z.array(ApiKey))
    .handler(async ({ input, context }) => {
      await requireManagedBot(context.db, input.botId, context.actor.id);
      return listApiKeys(context.db, input.botId);
    }),

  revoke: authenticated
    .meta(
      openapi({
        method: 'DELETE',
        path: '/bots/{botId}/keys/{keyId}',
        summary: "Revoke a bot's API key",
      }),
    )
    .input(BotId.extend({ keyId: z.uuid() }))
    .handler(async ({ input, context }) => {
      const workspaceId = await requireManagedBot(context.db, input.botId, context.actor.id);
      if (!(await revokeApiKey(context.db, input.botId, input.keyId)))
        throw new ORPCError('NOT_FOUND');
      await context.bots.revoke(input.botId, input.keyId);
      await audit(context.db, {
        workspaceId,
        actorId: context.actor.id,
        botId: input.botId,
        action: 'bots.keys.revoked',
        target: { keyId: input.keyId },
      });
    }),
};
