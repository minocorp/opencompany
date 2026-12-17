import type { Handler } from 'hono';
import { McpServer, createMcpHandler } from '@modelcontextprotocol/server';
import { getAsyncIteratorObjectSchemasDetails } from '@orpc/contract';
import { McpRegistrar } from '@orpc/mcp';
import {
  bearerToken,
  identify,
  identifyConnection,
  type Actor,
  type MemberActor,
} from '../auth/actor.ts';
import { isAccessToken } from '../auth/oauth.ts';
import { connectionMay } from '../auth/scopes.ts';
import { registerBotTools } from '../modules/tools/mcp.ts';
import { methodOf } from '../orpc/base.ts';
import { inputConverter } from '../orpc/json-schema.ts';
import { router } from '../orpc/router.ts';
import type { Services } from '../services.ts';
import { protectedResourceMetadataUrl } from './oauth.ts';

const multipartOnly = new Set(['files.upload']);

/** Room for the largest input, a 500,000-character document in UTF-8, and the JSON-RPC around it. */
const maxRequestBodySize = 2 * 1024 * 1024;

function registrar(
  allowed: (procedure: Parameters<typeof methodOf>[0], path: string[]) => boolean,
) {
  return new McpRegistrar(router, {
    converters: [inputConverter],
    filter: (procedure, path) =>
      !getAsyncIteratorObjectSchemasDetails(procedure['~orpc'].outputSchemas) &&
      !multipartOnly.has(path.join('.')) &&
      allowed(procedure, path),
  });
}

/**
 * MCP clients use a person's API key, a bot's key, or an OAuth token from an app the person
 * connected. Without one they get a challenge that points them at the OAuth metadata.
 */
export function mcp(services: Services): Handler {
  const registrars = {
    full: registrar(() => true),
    write: registrar((procedure, path) => connectionMay(path, methodOf(procedure), true)),
    read: registrar((procedure, path) => connectionMay(path, methodOf(procedure), false)),
  };
  const challenge = `Bearer resource_metadata="${protectedResourceMetadataUrl(services.publicUrl)}", scope="read write"`;

  const handler = createMcpHandler(
    async ({ authInfo }) => {
      const server = new McpServer({ name: 'opencompany', version: '0.0.0' });
      const actor = authInfo?.extra?.actor as Actor;
      const { connection } = actor;
      const tools = !connection
        ? registrars.full
        : connection.write
          ? registrars.write
          : registrars.read;
      await tools.register(server, { context: { ...services, actor } });
      if (actor.kind === 'human' && (!connection || connection.write))
        await registerBotTools(server, { ...services, actor: actor as MemberActor });
      return server;
    },
    { maxRequestBodySize },
  );

  return async (c) => {
    const token = bearerToken(c.req.raw.headers);
    const actor =
      token && isAccessToken(token)
        ? await identifyConnection(services.db, token)
        : await identify(c.req.raw.headers, services.db);
    if (!actor)
      return c.text('Unauthorized', 401, {
        'WWW-Authenticate': token ? `${challenge}, error="invalid_token"` : challenge,
      });
    return handler.fetch(c.req.raw, {
      authInfo: { token: '', clientId: actor.id, scopes: [], extra: { actor } },
    });
  };
}
