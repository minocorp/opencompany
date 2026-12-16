import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { CallToolResult, McpServer } from '@modelcontextprotocol/server';
import { members, workspaces, type JsonObject } from '@opencompany/db/schema';
import type { MemberActor } from '../../auth/actor.ts';
import type { Context } from '../../orpc/base.ts';
import { allowedFor, botsWithManifests, workspaceBots } from './available.ts';
import { callTool } from './router.ts';

const nameOf = (text: string) =>
  text
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-|-$/g, '') || 'bot';

const appMimeType = 'text/html;profile=mcp-app';

const mcpResourceUri = (botId: string, uri: string) => `ui://${botId}/${uri.slice('ui://'.length)}`;

const unavailable = (text: string): CallToolResult => ({
  content: [{ type: 'text', text }],
  isError: true,
});

export async function registerBotTools(
  server: McpServer,
  context: Context & { actor: MemberActor },
) {
  if (context.actor.kind !== 'human') return;
  const memberships = await context.db
    .select({ workspaceId: members.workspaceId, slug: workspaces.slug, role: members.role })
    .from(members)
    .innerJoin(workspaces, eq(workspaces.id, members.workspaceId))
    .where(eq(members.userId, context.actor.id));
  const offered = [];
  for (const membership of memberships) {
    const found = await botsWithManifests(
      context.db,
      await workspaceBots(context.db, membership.workspaceId),
    );
    for (const bot of found)
      for (const tool of bot.manifest.tools)
        if (allowedFor(tool, membership.role, 'mcp')) offered.push({ membership, bot, tool });
  }
  const taken = new Map<string, number>();
  for (const { bot, tool } of offered) {
    const short = `${nameOf(bot.name)}.${tool.name}`;
    taken.set(short, (taken.get(short) ?? 0) + 1);
  }
  const registered = new Set<string>();
  for (const { membership, bot, tool } of offered) {
    const short = `${nameOf(bot.name)}.${tool.name}`;
    const name = taken.get(short)! > 1 ? `${membership.slug}.${short}` : short;
    const resource = bot.manifest.resources.find(({ uri }) => uri === tool._meta?.ui?.resourceUri);
    const resourceUri = resource ? mcpResourceUri(bot.id, resource.uri) : null;
    if (resource && resourceUri && !registered.has(resourceUri)) {
      registered.add(resourceUri);
      server.registerResource(
        resourceUri,
        resourceUri,
        { title: `${bot.name} app`, mimeType: appMimeType },
        () => ({
          contents: [
            {
              uri: resourceUri,
              mimeType: appMimeType,
              text: resource.text,
              _meta: { ui: { csp: resource.csp } },
            },
          ],
        }),
      );
    }
    server.registerTool(
      name,
      {
        title: tool.title ?? `${bot.name}: ${tool.name}`,
        description: `${tool.description} (a tool of ${bot.name} in ${membership.slug})`,
        inputSchema: z.fromJSONSchema(tool.inputSchema as z.core.JSONSchema.JSONSchema),
        ...(resourceUri && { _meta: { ui: { resourceUri } } }),
      },
      async (input): Promise<CallToolResult> => {
        const outcome = await callTool(context, {
          botId: bot.id,
          tool: tool.name,
          surface: 'mcp',
          arguments: (input ?? {}) as JsonObject,
          place: { workspaceId: membership.workspaceId, anchor: null, context: {} },
        });
        if (outcome.status === 'offline') return unavailable(`${bot.name} is offline`);
        if (outcome.status === 'expired') return unavailable(`${bot.name} did not answer in time`);
        const settled =
          outcome.status === 'deferred' ? await context.bots.awaitCall(outcome.callId) : null;
        const result = settled ? settled.result : outcome.result;
        if (!result) return unavailable(`${bot.name} did not finish in time`);
        return result as CallToolResult;
      },
    );
  }
}
