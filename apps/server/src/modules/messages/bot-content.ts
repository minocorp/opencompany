import { and, eq, isNull } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { limits, toolsBoundIn, type Ui } from '@opencompany/protocol/catalog';
import { botCalls, botManifests, bots, runs, type JsonObject } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { Manifest } from '../bots/manifest.ts';

const onlyBots = (what: string) => new ORPCError('FORBIDDEN', { message: `Only bots can ${what}` });

export async function checkUi(db: Database, actor: { id: string; kind: string }, ui: Ui) {
  if (actor.kind !== 'bot') throw onlyBots('send interactive messages');
  if (JSON.stringify(ui).length > limits.bytes)
    throw new ORPCError('BAD_REQUEST', { message: `Keep ui under ${limits.bytes / 1024} KB` });
  const bound = toolsBoundIn(ui.spec);
  if (bound.length === 0) return ui as unknown as JsonObject;
  const [row] = await db
    .select({ manifest: botManifests.manifest })
    .from(bots)
    .innerJoin(botManifests, eq(botManifests.id, bots.manifestId))
    .where(eq(bots.userId, actor.id));
  const tools = new Map(
    (row ? Manifest.parse(row.manifest).tools : []).map((tool) => [tool.name, tool]),
  );
  for (const { elementKey, tool } of bound)
    if (!tools.get(tool)?.surfaces.includes('ui'))
      throw new ORPCError('BAD_REQUEST', {
        message: `${elementKey} calls ${tool}, which is not one of your tools with the ui surface`,
      });
  return ui as unknown as JsonObject;
}

export async function requireOwnRun(
  db: Database,
  actor: { id: string; kind: string },
  runId: string,
) {
  if (actor.kind !== 'bot') throw onlyBots('post in a run');
  const [run] = await db
    .select({ id: runs.id, channelId: runs.channelId })
    .from(runs)
    .where(and(eq(runs.id, runId), eq(runs.botId, actor.id), isNull(runs.endedAt)));
  if (!run)
    throw new ORPCError('BAD_REQUEST', { message: 'Post in a run of yours that is still going' });
  return run;
}

export async function requireOwnCall(
  db: Database,
  actor: { id: string; kind: string },
  callId: string,
  channelId: string,
) {
  if (actor.kind !== 'bot') throw onlyBots('answer tool calls');
  const [call] = await db
    .select({ context: botCalls.context })
    .from(botCalls)
    .where(and(eq(botCalls.id, callId), eq(botCalls.botId, actor.id)));
  if (!call || call.context.channelId !== channelId)
    throw new ORPCError('BAD_REQUEST', {
      message: 'Answer a tool call made to you in this channel',
    });
}
