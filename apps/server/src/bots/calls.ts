import { and, eq, inArray, type SQL } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { botCalls, type JsonObject } from '@opencompany/db/schema';
import type { CallFrame } from '@opencompany/protocol/gateway';
import { runLimitReached, startRun } from '../modules/runs/model.ts';
import { send, type Shared } from './shared.ts';

const callTimeout = 3_000;
const deferWindow = 15 * 60_000;

type CallOutcome =
  | { status: 'completed'; result: JsonObject }
  | { status: 'deferred' }
  | { status: 'expired' }
  | { status: 'offline' };

type CallRequest = {
  botId: string;
  workspaceId: string;
  userId: string | null;
  type: 'tool.called' | 'call.invited';
  tool?: string;
  surface?: string;
  arguments?: JsonObject;
  context?: JsonObject;
  data?: JsonObject;
  anchor?: { channelId: string; threadId: string | null } | null;
  onceKey?: string | null;
};

export type Calls = ReturnType<typeof createCalls>;

export function createCalls(shared: Shared) {
  const {
    db,
    logger,
    usage,
    track,
    waiters,
    notice,
    localConnections,
    isOnline,
    webhookOf,
    postSigned,
    announce,
    endRun,
  } = shared;

  async function sendCall(botId: string, callId: string) {
    const target = localConnections(botId)[0];
    if (!target) return false;
    const [call] = await db.select().from(botCalls).where(eq(botCalls.id, callId));
    if (!call || call.status !== 'pending') return true;
    target.inFlight.set(call.id, { kind: 'call', runId: call.runId });
    send(target, callFrame(call));
    return true;
  }

  function callFrame(call: typeof botCalls.$inferSelect): CallFrame {
    usage.count(call.botId, 'events');
    return {
      op: 'call',
      id: call.id,
      type: call.type,
      expiresAt: call.expiresAt.toISOString(),
      run: call.runId ? { id: call.runId } : null,
      data: call.context.data ?? {
        tool: call.tool,
        surface: call.surface,
        arguments: call.arguments,
        context: call.context,
        user: call.context.user ?? null,
      },
    };
  }

  async function settle(
    callId: string,
    status: 'completed' | 'deferred' | 'failed',
    result: JsonObject | null,
    botId?: string,
  ) {
    const deferred = status === 'deferred';
    const [call] = await db
      .update(botCalls)
      .set({
        status,
        result,
        ...(status === 'failed' && { onceKey: null }),
        ...(deferred
          ? { expiresAt: new Date(Date.now() + deferWindow) }
          : { completedAt: new Date() }),
      })
      .where(
        and(
          eq(botCalls.id, callId),
          botId ? eq(botCalls.botId, botId) : undefined,
          inArray(botCalls.status, deferred ? ['pending'] : ['pending', 'deferred']),
        ),
      )
      .returning();
    if (!call) return null;
    if (!deferred) await endRun(call.runId, status === 'completed' ? 'completed' : 'failed');
    waiters.get(callId)?.();
    await notice({ kind: 'settled', callId });
    if (!deferred) await shared.onSettled(call);
    return call;
  }

  async function expireCalls(where: SQL | undefined) {
    await db
      .update(botCalls)
      .set({ status: 'expired', onceKey: null, completedAt: new Date() })
      .where(where);
  }

  async function invoke(request: CallRequest): Promise<CallOutcome & { callId: string }> {
    if (request.onceKey) {
      const [taken] = await db
        .select({ id: botCalls.id })
        .from(botCalls)
        .where(eq(botCalls.onceKey, request.onceKey));
      if (taken) throw new ORPCError('CONFLICT', { message: 'Someone already handled this' });
    }
    const { anchor } = request;
    if (anchor && (await runLimitReached(db, request.botId)))
      throw new ORPCError('TOO_MANY_REQUESTS', {
        message: 'This bot is already running as many runs as it may',
        data: { quota: 'concurrentRuns' },
      });
    const call = await db.transaction(async (tx) => {
      const runId = anchor
        ? await startRun(tx, {
            botId: request.botId,
            workspaceId: request.workspaceId,
            anchor,
            requestedBy: request.userId,
          })
        : null;
      const [inserted] = await tx
        .insert(botCalls)
        .values({
          botId: request.botId,
          workspaceId: request.workspaceId,
          userId: request.userId,
          type: request.type,
          tool: request.tool ?? null,
          surface: request.surface ?? null,
          arguments: request.arguments ?? {},
          context: { ...request.context, ...(request.data && { data: request.data }) },
          runId,
          onceKey: request.onceKey ?? null,
          expiresAt: new Date(Date.now() + callTimeout),
        })
        .onConflictDoNothing({ target: botCalls.onceKey })
        .returning();
      if (!inserted) throw new ORPCError('CONFLICT', { message: 'Someone already handled this' });
      return inserted;
    });
    const { runId } = call;
    if (runId) await announce(runId);
    const outcome = await dispatchCall(call);
    if (outcome.status === 'expired' || outcome.status === 'offline') {
      await expireCalls(and(eq(botCalls.id, call.id), eq(botCalls.status, 'pending')));
      await endRun(runId, 'failed');
    }
    return { ...outcome, callId: call.id };
  }

  async function dispatchCall(call: typeof botCalls.$inferSelect): Promise<CallOutcome> {
    const settled = new Promise<void>((resolve) => waiters.set(call.id, resolve));
    try {
      if (!(await sendCall(call.botId, call.id))) {
        if (await isOnline(call.botId))
          await notice({ kind: 'call', botId: call.botId, callId: call.id });
        else {
          const target = await webhookOf(call.botId);
          if (!target) return { status: 'offline' };
          void track(callWebhook(target, call));
        }
      }
      const timeout = new Promise<'timeout'>((resolve) =>
        setTimeout(() => resolve('timeout'), callTimeout),
      );
      if ((await Promise.race([settled, timeout])) === 'timeout') return { status: 'expired' };
      const [row] = await db.select().from(botCalls).where(eq(botCalls.id, call.id));
      if (row?.status === 'deferred') return { status: 'deferred' };
      if (row?.status === 'completed') return { status: 'completed', result: row.result ?? {} };
      return { status: 'expired' };
    } finally {
      waiters.delete(call.id);
    }
  }

  async function callWebhook(
    target: { url: string; secret: string },
    call: typeof botCalls.$inferSelect,
  ) {
    try {
      const response = await postSigned(target, callFrame(call), callTimeout);
      if (!response.ok) return;
      const body = z
        .object({
          defer: z.boolean().optional(),
          result: z.record(z.string(), z.json()).optional(),
        })
        .safeParse(await response.json().catch(() => ({})));
      if (!body.success) return;
      if (body.data.defer) await settle(call.id, 'deferred', null);
      else await settle(call.id, 'completed', (body.data.result ?? {}) as JsonObject);
    } catch (error) {
      logger.warn({ err: error, callId: call.id }, 'bot call webhook failed');
    }
  }

  return { sendCall, settle, expireCalls, invoke };
}
