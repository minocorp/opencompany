import { eq } from 'drizzle-orm';
import {
  documents,
  issues,
  notifications,
  teams,
  type NotificationReason,
} from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { EventLog } from '../events/log.ts';
import type { Logger } from '../lib/logger.ts';
import { audienceOf } from './recipients.ts';

export type Inbox = ReturnType<typeof createInbox>;

type Entry = {
  userId: string;
  reason: NotificationReason;
  messageId?: string;
  issueId?: string;
  documentId?: string;
};

export function createInbox(db: Database, events: EventLog, logger: Logger) {
  const pending = new Set<Promise<unknown>>();

  function track(work: Promise<void>, context: Record<string, string>) {
    const guarded = work.catch((error: unknown) =>
      logger.error({ err: error, ...context }, 'inbox notification failed'),
    );
    pending.add(guarded);
    void guarded.finally(() => pending.delete(guarded));
    return guarded;
  }

  async function deliver(workspaceId: string, actorId: string | null, entries: Entry[]) {
    if (entries.length === 0) return;
    await events.write(actorId, async (tx, emit) => {
      const created = await tx
        .insert(notifications)
        .values(entries.map((entry) => ({ ...entry, workspaceId, actorId })))
        .returning({ id: notifications.id, userId: notifications.userId });
      for (const { id, userId } of created)
        emit(
          workspaceId,
          { type: 'notification.created', data: { notificationId: id } },
          { recipientId: userId },
        );
    });
  }

  async function announceMessage(messageId: string) {
    const audience = await audienceOf(db, messageId);
    if (!audience || audience.message.kind === 'direct') return;
    const { message, subject, mentionedIds } = audience;
    const reasonFor = (userId: string): NotificationReason | null =>
      mentionedIds.includes(userId)
        ? 'mention'
        : message.threadId
          ? 'reply'
          : subject
            ? 'comment'
            : null;
    await deliver(
      message.workspaceId,
      message.authorId,
      audience.userIds.flatMap((userId) => {
        const reason = reasonFor(userId);
        return reason ? [{ userId, reason, messageId }] : [];
      }),
    );
  }

  async function announceAssignment(issueId: string, actorId: string) {
    const [issue] = await db
      .select({ workspaceId: teams.workspaceId, assigneeId: issues.assigneeId })
      .from(issues)
      .innerJoin(teams, eq(teams.id, issues.teamId))
      .where(eq(issues.id, issueId));
    if (!issue?.assigneeId || issue.assigneeId === actorId) return;
    await deliver(issue.workspaceId, actorId, [
      { userId: issue.assigneeId, reason: 'assigned', issueId },
    ]);
  }

  async function announceDocumentMentions(
    documentId: string,
    userIds: string[],
    editorId: string | null,
  ) {
    const [document] = await db
      .select({ workspaceId: documents.workspaceId })
      .from(documents)
      .where(eq(documents.id, documentId));
    if (!document) return;
    await deliver(
      document.workspaceId,
      editorId,
      userIds
        .filter((userId) => userId !== editorId)
        .map((userId) => ({ userId, reason: 'page_mention' as const, documentId })),
    );
  }

  return {
    message: (messageId: string) => track(announceMessage(messageId), { messageId }),
    assignment: (issueId: string, actorId: string) =>
      track(announceAssignment(issueId, actorId), { issueId }),
    documentMentions: (documentId: string, userIds: string[], editorId: string | null) =>
      track(announceDocumentMentions(documentId, userIds, editorId), { documentId }),
    async idle() {
      while (pending.size > 0) await Promise.all(pending);
    },
  };
}
