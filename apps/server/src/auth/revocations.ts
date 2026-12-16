import { eq } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { sessions } from '@opencompany/db/schema';
import type { Channel, Database } from '@opencompany/db';
import type { Logger } from '../lib/logger.ts';
import { roleIn } from '../modules/workspaces/access.ts';

const channelName = 'opencompany_revocations';
const sessionsPerNotice = 100;
const longestTimer = 2 ** 31 - 1;
const retryAfter = 30_000;

const Notice = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('sessions'), sessionIds: z.array(z.uuid()) }),
  z.object({ kind: z.literal('membership'), workspaceId: z.uuid(), userId: z.uuid() }),
]);

type Notice = z.infer<typeof Notice>;

/** Something open on behalf of a session or a membership: a stream or a page connection. */
type Holder = {
  sessionId: string | null;
  userId: string;
  workspaceId: string | undefined;
  end(error: ORPCError<string, unknown>): void;
};

const sessionEnded = () => new ORPCError('UNAUTHORIZED', { message: 'Your session has ended' });

export type Revocations = ReturnType<typeof createRevocations>;

/**
 * Ends what is open on every instance once the session or membership it was opened with is
 * gone, and ends it when its session expires.
 */
export function createRevocations(db: Database, channel: Channel, logger: Logger) {
  /** Each open holder, with what re-checks its access. */
  const holders = new Map<Holder, () => void>();
  let unlisten: (() => Promise<void>) | undefined;

  function apply(notice: Notice) {
    for (const holder of holders.keys()) {
      if (notice.kind === 'sessions') {
        if (holder.sessionId && notice.sessionIds.includes(holder.sessionId))
          holder.end(sessionEnded());
      } else if (holder.workspaceId === notice.workspaceId && holder.userId === notice.userId) {
        holder.end(new ORPCError('NOT_FOUND'));
      }
    }
  }

  function receive(payload: string) {
    const notice = Notice.safeParse(JSON.parse(payload));
    if (!notice.success) return logger.warn({ payload }, 'ignored malformed revocation');
    apply(notice.data);
  }

  async function announce(notice: Notice) {
    apply(notice);
    await channel.notify(channelName, JSON.stringify(notice)).catch((error: unknown) => {
      logger.warn({ err: error }, 'failed to signal other instances');
    });
  }

  /** Returns the release to call once the holder closes. */
  function register(holder: Holder) {
    const { sessionId, userId, workspaceId } = holder;
    let timer: NodeJS.Timeout | undefined;
    let released = false;
    let round = 0;

    /** Catches what was revoked before this registered, then waits for the session to expire. */
    async function check(current: number) {
      const member = !workspaceId || (await roleIn(db, workspaceId, userId)) !== undefined;
      const [session] = sessionId
        ? await db
            .select({ expiresAt: sessions.expiresAt })
            .from(sessions)
            .where(eq(sessions.id, sessionId))
        : [];
      if (released || current !== round) return;
      if (!member) return holder.end(new ORPCError('NOT_FOUND'));
      if (!sessionId) return;
      const left = (session?.expiresAt.getTime() ?? 0) - Date.now();
      if (left <= 0) return holder.end(sessionEnded());
      later(Math.min(left, longestTimer));
    }

    function later(ms: number) {
      timer = setTimeout(checkSafely, ms);
      timer.unref();
    }

    function checkSafely() {
      clearTimeout(timer);
      const current = ++round;
      check(current).catch((error: unknown) => {
        logger.warn({ err: error }, 'failed to check access');
        if (!released && current === round) later(retryAfter);
      });
    }

    holders.set(holder, checkSafely);
    checkSafely();
    return () => {
      released = true;
      clearTimeout(timer);
      holders.delete(holder);
    };
  }

  return {
    register,

    async start() {
      let connected = false;
      // Notices sent while the listener was reconnecting are lost, so check everything again.
      unlisten = await channel.listen(channelName, receive, () => {
        if (connected) for (const recheck of holders.values()) recheck();
        connected = true;
      });
    },

    async stop() {
      await unlisten?.();
    },

    async endSessions(sessionIds: string[]) {
      for (let start = 0; start < sessionIds.length; start += sessionsPerNotice) {
        const ended = sessionIds.slice(start, start + sessionsPerNotice);
        await announce({ kind: 'sessions', sessionIds: ended });
      }
    },

    endMembership(workspaceId: string, userId: string) {
      return announce({ kind: 'membership', workspaceId, userId });
    },

    /** Gives a stream a signal that also aborts when its access ends; `check` then throws why. */
    watch(
      actor: { id: string; sessionId: string | null },
      request: AbortSignal | undefined,
      workspaceId?: string,
    ) {
      const revoked = new AbortController();
      const release = register({
        sessionId: actor.sessionId,
        userId: actor.id,
        workspaceId,
        end: (error) => revoked.abort(error),
      });
      return {
        signal: request ? AbortSignal.any([request, revoked.signal]) : revoked.signal,
        check() {
          if (revoked.signal.aborted) throw revoked.signal.reason;
        },
        release,
      };
    },
  };
}
