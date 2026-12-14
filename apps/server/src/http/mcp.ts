import type { Handler } from 'hono';
import { McpServer, createMcpHandler } from '@modelcontextprotocol/server';
import { getAsyncIteratorObjectSchemasDetails } from '@orpc/contract';
import { McpRegistrar } from '@orpc/mcp';
import { z } from 'zod';
import { Actor, identify } from '../auth/actor.ts';
import { router } from '../orpc/router.ts';
import type { Services } from '../services.ts';

const multipartOnly = new Set(['files.upload']);

export function mcp(services: Services): Handler {
  const registrar = new McpRegistrar(router, {
    filter: (procedure, path) =>
      !getAsyncIteratorObjectSchemasDetails(procedure['~orpc'].outputSchemas) &&
      !multipartOnly.has(path.join('.')),
  });

  const handler = createMcpHandler(async ({ authInfo }) => {
    const server = new McpServer({ name: 'opencompany', version: '0.0.0' });
    const actor = Actor.extend({ sessionId: z.uuid().nullable() }).parse(authInfo?.extra?.actor);
    await registrar.register(server, { context: { ...services, actor } });
    return server;
  });

  return async (c) => {
    const actor = await identify(c.req.raw.headers, services.db);
    if (!actor)
      return c.text('Unauthorized', 401, { 'WWW-Authenticate': 'Bearer realm="opencompany"' });
    return handler.fetch(c.req.raw, {
      authInfo: { token: '', clientId: actor.id, scopes: [], extra: { actor } },
    });
  };
}
