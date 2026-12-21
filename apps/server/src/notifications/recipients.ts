import { and, count, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import {
  calls,
  channelMembers,
  channels,
  documents,
  files,
  issues,
  members,
  mentions,
  messages,
  teams,
  users,
  webhooks,
  workspaces,
} from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { parseMentions } from '../modules/messages/mentions.ts';
import { isOpen } from '../modules/channels/access.ts';
import { identifierOf } from '../modules/issues/model.ts';
import type { DesktopNotification } from './desktop.ts';

type Person = { id: string | null; name: string };

type About =
  | { issueId: string; identifier: string; title: string }
  | { documentId: string; title: string };

type PushEvent =
  | {
      type: 'message';
      workspaceId: string;
      channelId: string;
      threadId: string | null;
      messageId: string;
      author: Person;
      channel: { name: string | null; kind: NonNullable<Sent>['kind'] };
      preview: string;
    }
  | ({
      type: 'comment';
      workspaceId: string;
      channelId: string;
      threadId: string | null;
      messageId: string;
      author: Person;
      preview: string;
    } & About)
  | {
      type: 'assignment';
      workspaceId: string;
      issueId: string;
      identifier: string;
      title: string;
      actor: Person;
    }
  | { type: 'call'; workspaceId: string; callId: string; channelId: string; caller: Person };

export type Delivery = { userIds: string[]; notification: DesktopNotification; event: PushEvent };

type Sent = Awaited<ReturnType<typeof findSent>>;

const previewLength = 180;

export type Audience = {
  message: NonNullable<Sent>;
  subject: Subject | null;
  userIds: string[];
  mentionedIds: string[];
};

export async function recipientsOf(db: Database, messageId: string): Promise<Delivery | null> {
  const audience = await audienceOf(db, messageId);
  if (!audience) return null;
  const { message, subject, userIds } = audience;
  const text = await preview(db, message);
  return {
    userIds,
    notification: describe(message, subject, text),
    event: eventOf(message, subject, text),
  };
}

export async function assignedIssue(db: Database, issueId: string, actorId: string) {
  const [issue] = await db
    .select({
      identifier: identifierOf,
      title: issues.title,
      assigneeId: issues.assigneeId,
      workspaceId: teams.workspaceId,
      slug: workspaces.slug,
    })
    .from(issues)
    .innerJoin(teams, eq(teams.id, issues.teamId))
    .innerJoin(workspaces, eq(workspaces.id, teams.workspaceId))
    .where(eq(issues.id, issueId));
  if (!issue?.assigneeId || issue.assigneeId === actorId) return null;
  return { ...issue, assigneeId: issue.assigneeId };
}

export async function assignmentOf(
  db: Database,
  issueId: string,
  actorId: string,
): Promise<Delivery | null> {
  const issue = await assignedIssue(db, issueId, actorId);
  if (!issue) return null;
  const [actor] = await db.select({ name: users.name }).from(users).where(eq(users.id, actorId));
  const actorName = actor?.name ?? 'Someone';
  return {
    userIds: [issue.assigneeId],
    notification: {
      title: `${issue.identifier} ${issue.title}`,
      body: `${actorName} assigned this to you`,
      url: `/${issue.slug}/issue/${issue.identifier}`,
      tag: issue.identifier,
    },
    event: {
      type: 'assignment',
      workspaceId: issue.workspaceId,
      issueId,
      identifier: issue.identifier,
      title: issue.title,
      actor: { id: actorId, name: actorName },
    },
  };
}

export async function ringOf(db: Database, callId: string): Promise<Delivery | null> {
  const [call] = await db
    .select({
      workspaceId: calls.workspaceId,
      channelId: channels.id,
      startedBy: calls.startedBy,
      callerName: users.name,
      kind: channels.kind,
      slug: workspaces.slug,
    })
    .from(calls)
    .innerJoin(channels, eq(channels.id, calls.channelId))
    .innerJoin(workspaces, eq(workspaces.id, calls.workspaceId))
    .leftJoin(users, eq(users.id, calls.startedBy))
    .where(and(eq(calls.id, callId), isNull(calls.endedAt)));
  if (!call?.startedBy || call.kind !== 'direct') return null;
  const callees = await db
    .select({ userId: channelMembers.userId })
    .from(channelMembers)
    .innerJoin(users, eq(users.id, channelMembers.userId))
    .where(
      and(
        eq(channelMembers.channelId, call.channelId),
        eq(users.kind, 'human'),
        ne(channelMembers.userId, call.startedBy),
      ),
    );
  if (callees.length === 0) return null;
  const caller = call.callerName ?? 'Someone';
  return {
    userIds: callees.map(({ userId }) => userId),
    notification: {
      title: caller,
      body: 'Incoming call',
      url: `/${call.slug}/c/${call.channelId}`,
      tag: callId,
    },
    event: {
      type: 'call',
      workspaceId: call.workspaceId,
      callId,
      channelId: call.channelId,
      caller: { id: call.startedBy, name: caller },
    },
  };
}

export async function audienceOf(db: Database, messageId: string): Promise<Audience | null> {
  const message = await findSent(db, messageId);
  if (!message || message.deletedAt || (!message.authorId && !message.webhookId)) return null;

  const subject = await subjectOf(db, message);
  const followers = new Set([
    ...(message.kind === 'direct' ? await channelAudience(db, message.channelId) : []),
    ...(message.threadId ? await threadParticipants(db, message.threadId) : []),
    ...(subject ? [...subject.ownerIds, ...(await commenters(db, message.channelId))] : []),
  ]);
  for (const userId of await mutedIn(db, message.channelId)) followers.delete(userId);
  const mentionedIds = await mentioned(db, message.id);
  const candidates = new Set([...mentionedIds, ...followers]);
  if (message.authorId) candidates.delete(message.authorId);
  const userIds = await visibleTo(db, message, [...candidates]);
  if (userIds.length === 0) return null;
  return { message, subject, userIds, mentionedIds };
}

type Subject = { title: string; url: string; tag: string; ownerIds: string[]; about: About };

const present = (ids: (string | null)[]) => ids.filter((id): id is string => id !== null);

async function subjectOf(db: Database, message: NonNullable<Sent>): Promise<Subject | null> {
  if (message.kind === 'issue') {
    const [issue] = await db
      .select({
        id: issues.id,
        title: issues.title,
        assigneeId: issues.assigneeId,
        creatorId: issues.creatorId,
      })
      .from(issues)
      .where(eq(issues.channelId, message.channelId));
    if (!issue) return null;
    return {
      title: `${message.channelName} ${issue.title}`,
      url: `/${message.slug}/issue/${message.channelName}`,
      tag: message.channelName!,
      ownerIds: present([issue.assigneeId, issue.creatorId]),
      about: { issueId: issue.id, identifier: message.channelName!, title: issue.title },
    };
  }
  if (message.kind === 'document') {
    const [document] = await db
      .select({ id: documents.id, title: documents.title, creatorId: documents.creatorId })
      .from(documents)
      .where(eq(documents.channelId, message.channelId));
    if (!document) return null;
    return {
      title: `Comment on ${document.title || 'Untitled'}`,
      url: `/${message.slug}/doc/${document.id}?comments=open`,
      tag: document.id,
      ownerIds: present([document.creatorId]),
      about: { documentId: document.id, title: document.title },
    };
  }
  return null;
}

async function commenters(db: Database, channelId: string) {
  const rows = await db
    .selectDistinct({ authorId: messages.authorId })
    .from(messages)
    .where(and(eq(messages.channelId, channelId), isNull(messages.deletedAt)));
  return present(rows.map(({ authorId }) => authorId));
}

async function findSent(db: Database, messageId: string) {
  const [message] = await db
    .select({
      id: messages.id,
      body: messages.body,
      threadId: messages.threadId,
      channelId: messages.channelId,
      authorId: messages.authorId,
      webhookId: messages.webhookId,
      deletedAt: messages.deletedAt,
      authorName: sql<string | null>`coalesce(${users.name}, ${webhooks.name})`,
      kind: channels.kind,
      channelName: channels.name,
      workspaceId: channels.workspaceId,
      slug: workspaces.slug,
    })
    .from(messages)
    .innerJoin(channels, eq(channels.id, messages.channelId))
    .innerJoin(workspaces, eq(workspaces.id, channels.workspaceId))
    .leftJoin(users, eq(users.id, messages.authorId))
    .leftJoin(webhooks, eq(webhooks.id, messages.webhookId))
    .where(eq(messages.id, messageId));
  return message;
}

async function mentioned(db: Database, messageId: string) {
  const rows = await db
    .select({ userId: mentions.userId })
    .from(mentions)
    .where(eq(mentions.messageId, messageId));
  return rows.map(({ userId }) => userId);
}

async function channelAudience(db: Database, channelId: string) {
  const rows = await db
    .select({ userId: channelMembers.userId })
    .from(channelMembers)
    .where(eq(channelMembers.channelId, channelId));
  return rows.map(({ userId }) => userId);
}

async function mutedIn(db: Database, channelId: string) {
  const rows = await db
    .select({ userId: channelMembers.userId })
    .from(channelMembers)
    .where(and(eq(channelMembers.channelId, channelId), eq(channelMembers.muted, true)));
  return rows.map(({ userId }) => userId);
}

async function threadParticipants(db: Database, threadId: string) {
  const rows = await db
    .selectDistinct({ authorId: messages.authorId })
    .from(messages)
    .where(
      and(
        or(eq(messages.id, threadId), eq(messages.threadId, threadId)),
        isNull(messages.deletedAt),
      ),
    );
  return rows.flatMap(({ authorId }) => (authorId ? [authorId] : []));
}

async function visibleTo(db: Database, message: NonNullable<Sent>, candidates: string[]) {
  if (candidates.length === 0) return [];
  const rows = isOpen(message.kind)
    ? await db
        .select({ userId: members.userId })
        .from(members)
        .where(
          and(eq(members.workspaceId, message.workspaceId), inArray(members.userId, candidates)),
        )
    : await db
        .select({ userId: channelMembers.userId })
        .from(channelMembers)
        .where(
          and(
            eq(channelMembers.channelId, message.channelId),
            inArray(channelMembers.userId, candidates),
          ),
        );
  return rows.map(({ userId }) => userId);
}

function describe(
  message: NonNullable<Sent>,
  subject: Subject | null,
  text: string,
): DesktopNotification {
  const author = message.authorName ?? 'Someone';
  if (subject)
    return { title: subject.title, body: `${author}: ${text}`, url: subject.url, tag: subject.tag };
  const place = message.kind === 'direct' ? author : `#${message.channelName}`;
  return {
    title: message.threadId ? `Thread in ${place}` : place,
    body: message.kind === 'direct' && !message.threadId ? text : `${author}: ${text}`,
    url: `/${message.slug}/c/${message.channelId}${message.threadId ? `?thread=${message.threadId}` : ''}`,
    tag: message.threadId ?? message.channelId,
  };
}

function eventOf(message: NonNullable<Sent>, subject: Subject | null, text: string): PushEvent {
  const shared = {
    workspaceId: message.workspaceId,
    channelId: message.channelId,
    threadId: message.threadId,
    messageId: message.id,
    author: { id: message.authorId, name: message.authorName ?? 'Someone' },
    preview: text,
  };
  if (subject) return { type: 'comment', ...shared, ...subject.about };
  return {
    type: 'message',
    ...shared,
    channel: { name: message.channelName, kind: message.kind },
  };
}

async function preview(db: Database, message: NonNullable<Sent>) {
  const mentionIds = parseMentions(message.body);
  const names = new Map(
    mentionIds.length === 0
      ? []
      : (
          await db
            .select({ id: users.id, name: users.name })
            .from(users)
            .where(inArray(users.id, mentionIds))
        ).map(({ id, name }) => [id, name]),
  );
  const text = message.body
    .replaceAll(
      /<@([0-9a-f-]{36})>/gi,
      (_, id: string) => `@${names.get(id.toLowerCase()) ?? 'someone'}`,
    )
    .replaceAll(/\*\*|__|~~|`/g, '')
    .replaceAll(/^[#>]+\s*/gm, '')
    .replaceAll(/\s+/g, ' ')
    .trim();
  if (text) return text.length > previewLength ? `${text.slice(0, previewLength)}…` : text;
  const [{ attached } = { attached: 0 }] = await db
    .select({ attached: count() })
    .from(files)
    .where(eq(files.messageId, message.id));
  return attached > 0 ? 'Sent an attachment' : '';
}
