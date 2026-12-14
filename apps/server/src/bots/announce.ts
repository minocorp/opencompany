import { and, count, desc, eq, gt, inArray, isNull, ne } from 'drizzle-orm';
import { botManifests, bots, channels, issues, messages, users } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { Logger } from '../lib/logger.ts';
import { Manifest } from '../modules/bots/manifest.ts';
import { audienceOf } from '../notifications/recipients.ts';
import type { BotPlatform } from './platform.ts';
import type { Enqueued } from './queue.ts';

const loopWindow = 10 * 60_000;
const loopLimit = 20;

export type Announcer = ReturnType<typeof createAnnouncer>;

export function createAnnouncer(db: Database, platform: BotPlatform, logger: Logger) {
  const pending = new Set<Promise<unknown>>();

  function track(work: Promise<unknown>, context: Record<string, unknown>) {
    const tracked = work.catch((error: unknown) => {
      logger.error({ err: error, ...context }, 'bot event failed');
    });
    pending.add(tracked);
    void tracked.finally(() => pending.delete(tracked));
    return tracked;
  }

  async function botsAmong(userIds: string[]) {
    if (userIds.length === 0) return [];
    const rows = await db
      .select({ id: bots.userId, manifest: botManifests.manifest })
      .from(bots)
      .leftJoin(botManifests, eq(botManifests.id, bots.manifestId))
      .where(inArray(bots.userId, userIds));
    return rows.map(({ id, manifest }) => ({
      id,
      acceptBots: manifest ? Manifest.parse(manifest).acceptBots : false,
    }));
  }

  async function kindOf(userId: string | null) {
    if (!userId) return null;
    const [user] = await db.select({ kind: users.kind }).from(users).where(eq(users.id, userId));
    return user?.kind ?? null;
  }

  async function loopTripped(channelId: string, threadId: string | null) {
    const inThread = threadId ? eq(messages.threadId, threadId) : isNull(messages.threadId);
    const [human] = await db
      .select({ createdAt: messages.createdAt })
      .from(messages)
      .innerJoin(users, eq(users.id, messages.authorId))
      .where(and(eq(messages.channelId, channelId), inThread, ne(users.kind, 'bot')))
      .orderBy(desc(messages.createdAt))
      .limit(1);
    const since = new Date(Math.max(Date.now() - loopWindow, human?.createdAt.getTime() ?? 0));
    const [botMessages] = await db
      .select({ total: count() })
      .from(messages)
      .innerJoin(users, eq(users.id, messages.authorId))
      .where(
        and(
          eq(messages.channelId, channelId),
          inThread,
          eq(users.kind, 'bot'),
          gt(messages.createdAt, since),
        ),
      );
    return (botMessages?.total ?? 0) > loopLimit;
  }

  async function addressable(
    actorId: string | null,
    botIds: string[],
    place: { channelId: string; threadId: string | null } | null,
  ) {
    const candidates = (await botsAmong(botIds)).filter(({ id }) => id !== actorId);
    if ((await kindOf(actorId)) !== 'bot') return candidates.map(({ id }) => id);
    if (place && (await loopTripped(place.channelId, place.threadId))) {
      logger.warn({ ...place, actorId }, 'stopped bots talking to each other');
      return [];
    }
    return candidates.filter(({ acceptBots }) => acceptBots).map(({ id }) => id);
  }

  async function message(messageId: string) {
    const audience = await audienceOf(db, messageId);
    if (!audience) return;
    const { message: sent, subject, mentionedIds } = audience;
    const botIds = await addressable(sent.authorId, audience.userIds, {
      channelId: sent.channelId,
      threadId: sent.threadId,
    });
    const [issue] =
      sent.kind === 'issue'
        ? await db
            .select({ assigneeId: issues.assigneeId })
            .from(issues)
            .where(eq(issues.channelId, sent.channelId))
        : [];
    const items: Enqueued[] = botIds.map((botId) => {
      const reasons: string[] = [];
      if (mentionedIds.includes(botId)) reasons.push('mention');
      if (sent.kind === 'direct') reasons.push('direct');
      if (issue?.assigneeId === botId) reasons.push('assigned_issue');
      if (reasons.length === 0) reasons.push(subject ? 'follower' : 'thread');
      return {
        botId,
        type: 'message.created',
        data: { messageId, reasons: [...new Set(reasons)] },
        actorId: sent.authorId,
      };
    });
    await platform.enqueue(items);
  }

  async function assignment(issueId: string, actorId: string, previousAssigneeId: string | null) {
    const [issue] = await db
      .select({ assigneeId: issues.assigneeId, channelId: issues.channelId })
      .from(issues)
      .where(eq(issues.id, issueId));
    if (!issue) return;
    const items: Enqueued[] = [];
    for (const botId of await addressable(
      actorId,
      issue.assigneeId ? [issue.assigneeId] : [],
      null,
    ))
      items.push({ botId, type: 'issue.assigned', data: { issueId }, actorId });
    if (previousAssigneeId && previousAssigneeId !== issue.assigneeId)
      for (const botId of await addressable(actorId, [previousAssigneeId], null))
        items.push({ botId, type: 'issue.unassigned', data: { issueId }, actorId });
    await platform.enqueue(items);
  }

  async function documentMentions(documentId: string, userIds: string[], editorId: string | null) {
    const botIds = await addressable(editorId, userIds, null);
    await platform.enqueue(
      botIds.map((botId) => ({
        botId,
        type: 'document.mentioned',
        data: { documentId },
        actorId: editorId,
      })),
    );
  }

  async function membership(
    channelId: string,
    userId: string,
    change: 'added' | 'removed',
    actorId: string,
  ) {
    const [bot] = await botsAmong([userId]);
    if (!bot || actorId === userId) return;
    const [channel] = await db
      .select({ id: channels.id })
      .from(channels)
      .where(eq(channels.id, channelId));
    if (!channel) return;
    await platform.enqueue([
      {
        botId: userId,
        type: change === 'added' ? 'channel.bot_added' : 'channel.bot_removed',
        data: { channelId },
        actorId,
      },
    ]);
  }

  return {
    message: (messageId: string) => track(message(messageId), { messageId }),
    assignment: (issueId: string, actorId: string, previousAssigneeId: string | null = null) =>
      track(assignment(issueId, actorId, previousAssigneeId), { issueId }),
    documentMentions: (documentId: string, userIds: string[], editorId: string | null) =>
      track(documentMentions(documentId, userIds, editorId), { documentId }),
    membership: (channelId: string, userId: string, change: 'added' | 'removed', actorId: string) =>
      track(membership(channelId, userId, change, actorId), { channelId }),
    async idle() {
      while (pending.size > 0) await Promise.all(pending);
      await platform.idle();
    },
  };
}
