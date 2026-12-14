import { and, eq, inArray } from 'drizzle-orm';
import {
  channelMembers,
  channels,
  documents,
  issues,
  members,
  runs,
  users,
  type JsonObject,
} from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { isOpen } from '../modules/channels/access.ts';
import { findCall } from '../modules/calls/model.ts';
import { findIssue } from '../modules/issues/access.ts';
import { findMessage } from '../modules/messages/access.ts';

export type Person = { id: string; name: string; kind: string };

type ChannelSummary = { id: string; name: string | null; kind: string; workspaceId: string };

async function channelVisibleToBot(db: Database, botId: string, channelId: string) {
  const [row] = await db
    .select({
      id: channels.id,
      name: channels.name,
      kind: channels.kind,
      workspaceId: channels.workspaceId,
      joined: channelMembers.userId,
    })
    .from(channels)
    .innerJoin(
      members,
      and(eq(members.workspaceId, channels.workspaceId), eq(members.userId, botId)),
    )
    .leftJoin(
      channelMembers,
      and(eq(channelMembers.channelId, channels.id), eq(channelMembers.userId, botId)),
    )
    .where(eq(channels.id, channelId));
  if (!row || (!isOpen(row.kind) && !row.joined)) return null;
  const { joined: _joined, ...channel } = row;
  return channel satisfies ChannelSummary;
}

export async function people(db: Database, ids: (string | null)[]) {
  const present = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (present.length === 0) return new Map<string, Person>();
  const rows = await db
    .select({ id: users.id, name: users.name, kind: users.kind })
    .from(users)
    .where(inArray(users.id, present));
  return new Map(rows.map((row) => [row.id, row]));
}

async function messagePayload(db: Database, botId: string, messageId: string) {
  const message = await findMessage(db, messageId).catch(() => null);
  if (!message) return null;
  const channel = await channelVisibleToBot(db, botId, message.channelId);
  if (!channel) return null;
  return { message, channel };
}

async function issuePayload(db: Database, botId: string, issueId: string) {
  const issue = await findIssue(db, issueId).catch(() => null);
  if (!issue) return null;
  const [row] = await db
    .select({ channelId: issues.channelId })
    .from(issues)
    .where(eq(issues.id, issueId));
  if (!row || !(await channelVisibleToBot(db, botId, row.channelId))) return null;
  return { issue, channelId: row.channelId };
}

async function documentPayload(db: Database, botId: string, documentId: string) {
  const [document] = await db
    .select({
      id: documents.id,
      title: documents.title,
      channelId: documents.channelId,
      workspaceId: documents.workspaceId,
    })
    .from(documents)
    .innerJoin(
      members,
      and(eq(members.workspaceId, documents.workspaceId), eq(members.userId, botId)),
    )
    .where(eq(documents.id, documentId));
  return document ?? null;
}

export async function hydrateAddressed(
  db: Database,
  botId: string,
  type: string,
  data: JsonObject,
): Promise<{ data: JsonObject; channelId: string | null; threadId: string | null } | null> {
  switch (type) {
    case 'message.created': {
      const payload = await messagePayload(db, botId, data.messageId as string);
      if (!payload) return null;
      return {
        data: { reasons: data.reasons ?? [], ...payload } as unknown as JsonObject,
        channelId: payload.channel.id,
        threadId: payload.message.threadId ?? payload.message.id,
      };
    }
    case 'issue.assigned':
    case 'issue.unassigned': {
      const payload = await issuePayload(db, botId, data.issueId as string);
      if (!payload) return null;
      return {
        data: { issue: payload.issue } as unknown as JsonObject,
        channelId: payload.channelId,
        threadId: null,
      };
    }
    case 'document.mentioned': {
      const document = await documentPayload(db, botId, data.documentId as string);
      if (!document) return null;
      return {
        data: { document, excerpt: data.excerpt ?? '' } as unknown as JsonObject,
        channelId: document.channelId,
        threadId: null,
      };
    }
    case 'channel.bot_added':
    case 'channel.bot_removed': {
      const [channel] = await db
        .select({ id: channels.id, name: channels.name, kind: channels.kind })
        .from(channels)
        .where(eq(channels.id, data.channelId as string));
      if (!channel) return null;
      return { data: { channel }, channelId: null, threadId: null };
    }
    case 'call.ended': {
      const call = await findCall(db, data.callId as string).catch(() => null);
      if (!call) return null;
      const { participants: _participants, bots: _bots, transcribing, ...rest } = call;
      return {
        data: { call: rest, transcribed: transcribing } as unknown as JsonObject,
        channelId: null,
        threadId: null,
      };
    }
    case 'run.cancelled':
    case 'run.wait_expired': {
      const [run] = await db
        .select({
          id: runs.id,
          title: runs.title,
          channelId: runs.channelId,
          threadId: runs.threadId,
          status: runs.status,
        })
        .from(runs)
        .where(and(eq(runs.id, data.runId as string), eq(runs.botId, botId)));
      if (!run) return null;
      return { data: { run } as unknown as JsonObject, channelId: null, threadId: null };
    }
    default:
      return { data, channelId: null, threadId: null };
  }
}

export async function hydrateObserved(
  db: Database,
  botId: string,
  event: { type: string; channelId: string | null; data: JsonObject },
): Promise<JsonObject | null> {
  if (event.channelId && !(await channelVisibleToBot(db, botId, event.channelId))) return null;
  const { data } = event;
  if (event.type.startsWith('message.') || event.type.startsWith('reaction.')) {
    if (event.type === 'message.deleted') return data;
    const payload = await messagePayload(db, botId, data.messageId as string);
    if (!payload) return null;
    return { ...data, ...payload } as unknown as JsonObject;
  }
  if (event.type === 'issue.created' || event.type === 'issue.updated') {
    const payload = await issuePayload(db, botId, data.issueId as string);
    if (!payload) return null;
    return { ...data, issue: payload.issue } as unknown as JsonObject;
  }
  return data;
}
