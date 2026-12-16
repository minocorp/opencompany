import { and, eq } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { Ui, bindingsOf } from '@opencompany/protocol/catalog';
import {
  botCalls,
  ephemeralMessages,
  messages,
  runs,
  type JsonObject,
} from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { requireChannel } from '../channels/access.ts';
import { requireMember } from '../workspaces/access.ts';
import { toolRole } from './available.ts';

type Source = { messageId: string } | { formId: string };

type Press = {
  botId: string;
  userId: string;
  source: Source;
  elementId: string | null;
  tool: string;
  surface: 'ui' | 'app';
};

type Pressable = {
  channelId: string;
  threadId: string | null;
  authorId: string | null;
  ui: JsonObject | null;
  app: JsonObject | null;
  runId: string | null;
};

async function findForm(db: Database, formId: string, userId: string): Promise<Pressable> {
  const [call] = await db
    .select({
      botId: botCalls.botId,
      userId: botCalls.userId,
      context: botCalls.context,
      result: botCalls.result,
      runId: botCalls.runId,
    })
    .from(botCalls)
    .where(eq(botCalls.id, formId));
  const form = (call?.result?._meta as { opencompany?: { form?: { ui?: JsonObject } } } | undefined)
    ?.opencompany?.form;
  const channelId = call?.context.channelId;
  if (!call || call.userId !== userId || !form?.ui || typeof channelId !== 'string')
    throw new ORPCError('NOT_FOUND');
  const threadId = call.context.threadId;
  return {
    channelId,
    threadId: typeof threadId === 'string' ? threadId : null,
    authorId: call.botId,
    ui: form.ui,
    app: null,
    runId: call.runId,
  };
}

async function findPressable(db: Database, source: Source, userId: string): Promise<Pressable> {
  if ('formId' in source) return findForm(db, source.formId, userId);
  const { messageId } = source;
  const [message] = await db
    .select({
      channelId: messages.channelId,
      threadId: messages.threadId,
      authorId: messages.authorId,
      ui: messages.ui,
      app: messages.app,
      runId: messages.runId,
      deletedAt: messages.deletedAt,
    })
    .from(messages)
    .where(eq(messages.id, messageId));
  if (message && !message.deletedAt) return { ...message, threadId: message.threadId ?? messageId };
  const [ephemeral] = await db
    .select({
      channelId: ephemeralMessages.channelId,
      threadId: ephemeralMessages.threadId,
      authorId: ephemeralMessages.authorId,
      ui: ephemeralMessages.ui,
    })
    .from(ephemeralMessages)
    .where(and(eq(ephemeralMessages.id, messageId), eq(ephemeralMessages.recipientId, userId)));
  if (ephemeral) return { ...ephemeral, app: null, runId: null };
  throw new ORPCError('NOT_FOUND');
}

const refuse = (message: string) => new ORPCError('FORBIDDEN', { message });

export async function checkPress(db: Database, press: Press) {
  const found = await findPressable(db, press.source, press.userId);
  const channel = await requireChannel(db, found.channelId, press.userId);
  if (found.authorId !== press.botId) throw new ORPCError('NOT_FOUND');
  const sourceId = 'formId' in press.source ? press.source.formId : press.source.messageId;
  const place = {
    workspaceId: channel.workspaceId,
    channelId: found.channelId,
    threadId: found.threadId,
    onceKey: null as string | null,
  };
  if (press.surface === 'app') {
    if (!found.app) throw new ORPCError('NOT_FOUND');
    return place;
  }
  const ui = Ui.safeParse(found.ui);
  if (!ui.success || !press.elementId) throw new ORPCError('NOT_FOUND');
  const element = ui.data.spec.elements[press.elementId];
  if (!element || !bindingsOf(element, 'press').some(({ action }) => action === press.tool))
    throw new ORPCError('NOT_FOUND', { message: 'That button does not call this tool' });
  const props = element.props as {
    disabled?: unknown;
    once?: boolean;
    allowed?: { userIds?: string[]; roles?: string[]; excludeRequester?: boolean };
  };
  if (props.disabled === true) throw refuse('This button is turned off');
  const allowed = props.allowed;
  if (allowed?.userIds && !allowed.userIds.includes(press.userId))
    throw refuse('This button is for someone else');
  if (allowed?.roles) {
    const role = await requireMember(db, channel.workspaceId, press.userId);
    if (!allowed.roles.includes(toolRole(role))) throw refuse('This button is for admins');
  }
  if (allowed?.excludeRequester && found.runId) {
    const [run] = await db
      .select({ requestedBy: runs.requestedBy })
      .from(runs)
      .where(eq(runs.id, found.runId));
    if (run?.requestedBy === press.userId)
      throw refuse('Someone other than the requester has to press this');
  }
  if (props.once) place.onceKey = `${sourceId}:${press.elementId}`;
  return place;
}
