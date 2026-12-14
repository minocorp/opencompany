import { eq } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { botManifests, bots, type JsonObject } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { authenticated } from '../../orpc/base.ts';
import { requireMember } from '../workspaces/access.ts';
import { Manifest } from './manifest.ts';

const AppResource = z.object({
  uri: z.string(),
  text: z.string(),
  csp: z.object({
    connectDomains: z.array(z.string()),
    resourceDomains: z.array(z.string()),
    frameDomains: z.array(z.string()),
  }),
});

export async function approvedManifestOf(db: Database, botId: string) {
  const [row] = await db
    .select({ workspaceId: bots.workspaceId, manifest: botManifests.manifest })
    .from(bots)
    .leftJoin(botManifests, eq(botManifests.id, bots.manifestId))
    .where(eq(bots.userId, botId));
  if (!row) return null;
  return {
    workspaceId: row.workspaceId,
    manifest: row.manifest ? Manifest.parse(row.manifest) : null,
  };
}

export async function checkApp(
  db: Database,
  actor: { id: string; kind: string },
  app: { resourceUri: string; toolInput: JsonObject | null; toolResult: JsonObject | null },
) {
  if (actor.kind !== 'bot')
    throw new ORPCError('FORBIDDEN', { message: 'Only bots can send apps' });
  const found = await approvedManifestOf(db, actor.id);
  if (!found?.manifest?.resources.some(({ uri }) => uri === app.resourceUri))
    throw new ORPCError('BAD_REQUEST', {
      message: `${app.resourceUri} is not one of the resources in your approved manifest`,
    });
  return app as unknown as JsonObject;
}

export const apps = {
  resource: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/bots/{botId}/resources',
        summary: 'Read one of a bot’s app resources',
        description:
          'Returns the HTML of an approved `ui://` resource and the domains it may reach. Clients show it in a sandboxed frame.',
      }),
    )
    .input(z.object({ botId: z.uuid(), uri: z.string() }))
    .output(AppResource)
    .handler(async ({ input, context }) => {
      const found = await approvedManifestOf(context.db, input.botId);
      if (!found) throw new ORPCError('NOT_FOUND');
      await requireMember(context.db, found.workspaceId, context.actor.id);
      const resource = found.manifest?.resources.find(({ uri }) => uri === input.uri);
      if (!resource) throw new ORPCError('NOT_FOUND');
      return resource;
    }),
};
