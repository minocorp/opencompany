import { asc, eq, inArray } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import {
  botCalls,
  botManifests,
  bots,
  channelMembers,
  messages,
  users,
  type JsonObject,
} from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { botGrant } from '../../auth/actor.ts';
import { createDelegatedToken } from '../../auth/delegated.ts';
import { authenticated, type Context } from '../../orpc/base.ts';
import { requireChannel, requireJoined } from '../channels/access.ts';
import { requireIssue } from '../issues/access.ts';
import { requireMessage, requireThreadRoot } from '../messages/access.ts';
import { requireMember } from '../workspaces/access.ts';
import { requireCall } from '../calls/access.ts';
import { seatedBots } from '../calls/bots.ts';
import { approvedManifestOf } from '../bots/apps.ts';
import { Manifest, Surface, Tool } from '../bots/manifest.ts';
import { checkArguments } from './arguments.ts';
import { checkPress } from './presses.ts';

const ListedSurface = z.enum(['slash', 'message_action', 'issue_action', 'voice']);

const CalledSurface = z.enum(['slash', 'message_action', 'issue_action', 'ui', 'app', 'voice']);

const AvailableTool = z.object({
  botId: z.uuid(),
  botName: z.string(),
  name: z.string(),
  title: z.string().nullable(),
  description: z.string(),
  inputSchema: z.record(z.string(), z.json()),
  surfaces: z.array(Surface),
});

const CallContext = z.object({
  channelId: z.uuid().optional(),
  threadId: z.uuid().optional(),
  messageId: z.uuid().optional(),
  issueId: z.uuid().optional(),
  elementId: z.string().max(100).optional(),
  formId: z.uuid().optional(),
  callId: z.uuid().optional(),
  home: z.literal(true).optional(),
});

const CallOutcome = z.object({
  callId: z.uuid(),
  status: z.enum(['completed', 'deferred', 'expired', 'offline']),
  result: z.record(z.string(), z.json()).nullable(),
});

type Place = {
  workspaceId: string;
  anchor: { channelId: string; threadId: string | null } | null;
  context: JsonObject;
  onceKey?: string | null;
};

export async function botsWithManifests(db: Database, botIds: string[]) {
  if (botIds.length === 0) return [];
  const rows = await db
    .select({ id: bots.userId, name: users.name, manifest: botManifests.manifest })
    .from(bots)
    .innerJoin(users, eq(users.id, bots.userId))
    .innerJoin(botManifests, eq(botManifests.id, bots.manifestId))
    .where(inArray(bots.userId, botIds))
    .orderBy(asc(users.name));
  return rows.map((row) => ({ ...row, manifest: Manifest.parse(row.manifest) }));
}

export function allowedFor(tool: Tool, role: string, surface: Surface) {
  if (!tool.surfaces.includes(surface)) return false;
  if (!tool.who) return true;
  const effective = role === 'owner' ? 'admin' : role;
  return tool.who.roles.includes(effective as 'admin' | 'member');
}

async function channelBots(db: Database, channelId: string) {
  const rows = await db
    .select({ userId: channelMembers.userId })
    .from(channelMembers)
    .innerJoin(bots, eq(bots.userId, channelMembers.userId))
    .where(eq(channelMembers.channelId, channelId));
  return rows.map(({ userId }) => userId);
}

export async function workspaceBots(db: Database, workspaceId: string) {
  const rows = await db
    .select({ userId: bots.userId })
    .from(bots)
    .where(eq(bots.workspaceId, workspaceId));
  return rows.map(({ userId }) => userId);
}

async function resolvePlace(
  context: Context & { actor: { id: string } },
  botId: string,
  surface: z.infer<typeof CalledSurface>,
  given: z.infer<typeof CallContext>,
  tool: string,
): Promise<Place> {
  const { db } = context;
  const userId = context.actor.id;
  const requireBotIn = async (channelId: string) => {
    if (!(await channelBots(db, channelId)).includes(botId))
      throw new ORPCError('NOT_FOUND', { message: 'That bot is not in this channel' });
  };
  switch (surface) {
    case 'voice': {
      if (!given.callId) throw new ORPCError('BAD_REQUEST', { message: 'callId is required' });
      const call = await requireCall(db, given.callId, context.actor);
      if (call.endedAt) throw new ORPCError('CONFLICT', { message: 'The call has ended' });
      if (!(await seatedBots(db, call.id)).includes(botId))
        throw new ORPCError('NOT_FOUND', { message: 'That bot is not in this call' });
      return {
        workspaceId: call.workspaceId,
        anchor: { channelId: call.chatChannelId, threadId: null },
        context: { channelId: call.chatChannelId, threadId: null, callId: call.id },
      };
    }
    case 'slash': {
      if (!given.channelId)
        throw new ORPCError('BAD_REQUEST', { message: 'channelId is required' });
      const channel = await requireChannel(db, given.channelId, userId);
      requireJoined(channel);
      await requireBotIn(channel.id);
      if (given.threadId) await requireThreadRoot(db, given.threadId, channel.id);
      return {
        workspaceId: channel.workspaceId,
        anchor: { channelId: channel.id, threadId: given.threadId ?? null },
        context: {
          channelId: channel.id,
          threadId: given.threadId ?? null,
          callId: given.callId ?? null,
        },
      };
    }
    case 'message_action': {
      if (!given.messageId)
        throw new ORPCError('BAD_REQUEST', { message: 'messageId is required' });
      const { message, channel } = await requireMessage(db, given.messageId, userId);
      if (message.deletedAt) throw new ORPCError('NOT_FOUND');
      await requireBotIn(channel.id);
      const [row] = await db
        .select({ threadId: messages.threadId })
        .from(messages)
        .where(eq(messages.id, message.id));
      const threadId = row?.threadId ?? message.id;
      return {
        workspaceId: channel.workspaceId,
        anchor: { channelId: channel.id, threadId },
        context: { channelId: channel.id, threadId, messageId: message.id },
      };
    }
    case 'issue_action': {
      if (!given.issueId) throw new ORPCError('BAD_REQUEST', { message: 'issueId is required' });
      const issue = await requireIssue(db, given.issueId, userId);
      return {
        workspaceId: issue.workspaceId,
        anchor: { channelId: issue.channelId, threadId: null },
        context: { channelId: issue.channelId, issueId: issue.id },
      };
    }
    case 'ui':
    case 'app': {
      if (surface === 'app' && given.home) {
        const found = await approvedManifestOf(db, botId);
        if (!found?.manifest?.home) throw new ORPCError('NOT_FOUND');
        await requireMember(db, found.workspaceId, userId);
        return { workspaceId: found.workspaceId, anchor: null, context: { home: true } };
      }
      const source = given.messageId
        ? { messageId: given.messageId }
        : given.formId && surface === 'ui'
          ? { formId: given.formId }
          : null;
      if (!source) throw new ORPCError('BAD_REQUEST', { message: 'messageId is required' });
      const press = await checkPress(db, {
        botId,
        userId,
        source,
        elementId: given.elementId ?? null,
        tool,
        surface,
      });
      return {
        workspaceId: press.workspaceId,
        anchor: { channelId: press.channelId, threadId: press.threadId },
        onceKey: press.onceKey,
        context: {
          channelId: press.channelId,
          threadId: press.threadId,
          ...source,
          elementId: given.elementId ?? null,
        },
      };
    }
  }
}

export async function callTool(
  context: Context & { actor: { id: string; name: string; kind: string } },
  request: {
    botId: string;
    tool: string;
    surface: z.infer<typeof CalledSurface> | 'mcp';
    arguments: JsonObject;
    place: Place;
  },
) {
  const { db } = context;
  const role = await requireMember(db, request.place.workspaceId, context.actor.id);
  const [bot] = await botsWithManifests(db, [request.botId]);
  if (!bot || bot.manifest === null) throw new ORPCError('NOT_FOUND', { message: 'No such tool' });
  const tool = bot.manifest.tools.find(({ name }) => name === request.tool);
  if (!tool || !allowedFor(tool, role, request.surface))
    throw new ORPCError('NOT_FOUND', { message: 'No such tool' });
  const checked = await checkArguments(db, tool.inputSchema, request.arguments, {
    workspaceId: request.place.workspaceId,
    userId: context.actor.id,
  });
  const grant = await botGrant(db, request.botId);
  const userToken =
    context.actor.kind === 'human' && grant
      ? await createDelegatedToken(db, {
          botId: request.botId,
          userId: context.actor.id,
          scopes: grant.scopes,
        })
      : null;
  const outcome = await context.bots.invoke({
    botId: request.botId,
    workspaceId: request.place.workspaceId,
    userId: context.actor.id,
    type: 'tool.called',
    tool: request.tool,
    surface: request.surface,
    arguments: checked,
    context: {
      ...request.place.context,
      user: { id: context.actor.id, name: context.actor.name, kind: context.actor.kind },
      userToken,
    },
    anchor: request.place.anchor,
    onceKey: request.place.onceKey ?? null,
  });
  return {
    callId: outcome.callId,
    status: outcome.status,
    result: outcome.status === 'completed' ? outcome.result : null,
  };
}

export const tools = {
  list: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/workspaces/{workspaceId}/tools',
        summary: 'List the bot tools you can use in a place',
        description:
          'Slash and message tools come from bots in the channel, voice tools from bots in the call (`callId`), issue tools from every bot in the workspace.',
      }),
    )
    .input(
      z.object({
        workspaceId: z.uuid(),
        surface: ListedSurface,
        channelId: z.uuid().optional(),
        callId: z.uuid().optional(),
      }),
    )
    .output(z.array(AvailableTool))
    .handler(async ({ input, context }) => {
      const role = await requireMember(context.db, input.workspaceId, context.actor.id);
      let botIds: string[];
      if (input.surface === 'issue_action')
        botIds = await workspaceBots(context.db, input.workspaceId);
      else if (input.surface === 'voice') {
        if (!input.callId) throw new ORPCError('BAD_REQUEST', { message: 'callId is required' });
        const call = await requireCall(context.db, input.callId, context.actor);
        if (call.workspaceId !== input.workspaceId) throw new ORPCError('NOT_FOUND');
        botIds = await seatedBots(context.db, call.id);
      } else {
        if (!input.channelId)
          throw new ORPCError('BAD_REQUEST', { message: 'channelId is required' });
        const channel = await requireChannel(context.db, input.channelId, context.actor.id);
        if (channel.workspaceId !== input.workspaceId) throw new ORPCError('NOT_FOUND');
        botIds = await channelBots(context.db, channel.id);
      }
      return (await botsWithManifests(context.db, botIds)).flatMap((bot) =>
        bot.manifest.tools
          .filter((tool) => allowedFor(tool, role, input.surface))
          .map((tool) => ({
            botId: bot.id,
            botName: bot.name,
            name: tool.name,
            title: tool.title ?? null,
            description: tool.description,
            inputSchema: tool.inputSchema as Record<string, z.core.util.JSONType>,
            surfaces: tool.surfaces,
          })),
      );
    }),

  invoke: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/bots/{botId}/tools/{tool}/calls',
        summary: "Call a bot's tool",
        description:
          'Waits up to three seconds for the bot. status is deferred when the bot will answer later, expired when it did not answer in time, and offline when it has no connection and no webhook.',
      }),
    )
    .input(
      z.object({
        botId: z.uuid(),
        tool: z.string(),
        surface: CalledSurface,
        arguments: z.record(z.string(), z.json()).default({}),
        context: CallContext.default({}),
      }),
    )
    .output(CallOutcome)
    .handler(async ({ input, context }) => {
      const place = await resolvePlace(
        context,
        input.botId,
        input.surface,
        input.context,
        input.tool,
      );
      return callTool(context, {
        botId: input.botId,
        tool: input.tool,
        surface: input.surface,
        arguments: input.arguments as JsonObject,
        place,
      });
    }),

  respond: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/calls/{callId}/result',
        summary: 'Answer a deferred tool call',
        description: 'Only the bot that was called can answer, within fifteen minutes.',
      }),
    )
    .input(z.object({ callId: z.uuid(), result: z.record(z.string(), z.json()) }))
    .handler(async ({ input, context }) => {
      const [call] = await context.db
        .select({ botId: botCalls.botId, status: botCalls.status })
        .from(botCalls)
        .where(eq(botCalls.id, input.callId));
      if (!call || call.botId !== context.actor.id) throw new ORPCError('NOT_FOUND');
      if (!['pending', 'deferred'].includes(call.status))
        throw new ORPCError('CONFLICT', { message: 'This call is over' });
      await context.bots.settle(input.callId, 'completed', input.result as JsonObject);
    }),
};
