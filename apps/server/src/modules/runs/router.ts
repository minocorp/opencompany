import { and, asc, desc, eq, inArray, isNull, max, sql } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { runs as table, runSteps, type JsonObject } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { authenticated } from '../../orpc/base.ts';
import { endedStatuses, runLimitReached, startRun } from '../../bots/runs.ts';
import { isManager, requireChannel, requireJoined } from '../channels/access.ts';
import { requireThreadRoot } from '../messages/access.ts';

const Step = z.object({
  id: z.uuid(),
  label: z.string(),
  status: z.enum(['running', 'done', 'failed']),
  detail: z.string().nullable(),
  startedAt: z.date(),
  endedAt: z.date().nullable(),
});

const Run = z.object({
  id: z.uuid(),
  botId: z.uuid(),
  channelId: z.uuid(),
  threadId: z.uuid().nullable(),
  title: z.string().nullable(),
  status: z.enum(['working', 'waiting', 'completed', 'failed', 'cancelled', 'stalled']),
  visible: z.boolean(),
  detached: z.boolean(),
  cancelRequestedAt: z.date().nullable(),
  requestedBy: z.uuid().nullable(),
  waitingUntil: z.date().nullable(),
  usage: z.record(z.string(), z.json()),
  startedAt: z.date(),
  lastActiveAt: z.date(),
  endedAt: z.date().nullable(),
  steps: z.array(Step),
});

type Run = z.infer<typeof Run>;

const Usage = z.object({
  inputTokens: z.number().int().min(0).optional(),
  outputTokens: z.number().int().min(0).optional(),
  costUsd: z.number().min(0).optional(),
  model: z.string().max(100).optional(),
});

const RunId = z.object({ runId: z.uuid() });

const maximumWait = 7 * 24 * 60 * 60_000;

const columns = {
  id: table.id,
  botId: table.botId,
  workspaceId: table.workspaceId,
  channelId: table.channelId,
  threadId: table.threadId,
  title: table.title,
  status: table.status,
  visible: table.visible,
  detached: table.detached,
  cancelRequestedAt: table.cancelRequestedAt,
  requestedBy: table.requestedBy,
  waitingUntil: table.waitingUntil,
  usage: table.usage,
  startedAt: table.startedAt,
  lastActiveAt: table.lastActiveAt,
  endedAt: table.endedAt,
};

async function withSteps(db: Database, rows: (Omit<Run, 'steps'> & { workspaceId: string })[]) {
  if (rows.length === 0) return [];
  const steps = await db
    .select()
    .from(runSteps)
    .where(
      inArray(
        runSteps.runId,
        rows.map(({ id }) => id),
      ),
    )
    .orderBy(asc(runSteps.position));
  return rows.map((run) => ({ ...run, steps: steps.filter((step) => step.runId === run.id) }));
}

async function findRun(db: Database, runId: string) {
  const [run] = await db.select(columns).from(table).where(eq(table.id, runId));
  if (!run) throw new ORPCError('NOT_FOUND');
  return run;
}

type Context = Parameters<Parameters<typeof authenticated.handler>[0]>[0]['context'];

async function requireOwnRun(context: Context, runId: string) {
  const run = await findRun(context.db, runId);
  if (run.botId !== context.actor.id) throw new ORPCError('NOT_FOUND');
  return run;
}

async function announce(
  context: Context,
  run: { id: string; workspaceId: string; channelId: string },
) {
  await context.events.write(context.actor.id, async (_tx, emit) =>
    emit(
      run.workspaceId,
      { type: 'run.updated', data: { runId: run.id } },
      { channelId: run.channelId },
    ),
  );
}

const isEnded = (status: string) => (endedStatuses as readonly string[]).includes(status);

const requireGoing = (run: { status: string }) => {
  if (isEnded(run.status)) throw new ORPCError('CONFLICT', { message: 'This run is over' });
};

export const runs = {
  list: authenticated
    .meta(
      openapi({
        method: 'GET',
        path: '/channels/{channelId}/runs',
        summary: 'List bot runs in a channel',
        description: 'Runs still going come first, then the most recent that ended.',
      }),
    )
    .input(
      z.object({
        channelId: z.uuid(),
        threadId: z.uuid().optional(),
        limit: z.coerce.number().int().min(1).max(100).default(20),
      }),
    )
    .output(z.array(Run))
    .handler(async ({ input, context }) => {
      await requireChannel(context.db, input.channelId, context.actor.id);
      const rows = await context.db
        .select(columns)
        .from(table)
        .where(
          and(
            eq(table.channelId, input.channelId),
            input.threadId ? eq(table.threadId, input.threadId) : undefined,
          ),
        )
        .orderBy(sql`${table.endedAt} is null desc`, desc(table.startedAt))
        .limit(input.limit);
      return withSteps(context.db, rows);
    }),

  get: authenticated
    .meta(openapi({ method: 'GET', path: '/runs/{runId}', summary: 'Get a run' }))
    .input(RunId)
    .output(Run)
    .handler(async ({ input, context }) => {
      const run = await findRun(context.db, input.runId);
      await requireChannel(context.db, run.channelId, context.actor.id);
      const [found] = await withSteps(context.db, [run]);
      return found!;
    }),

  start: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/runs',
        summary: 'Start a run',
        description:
          'Events and tool calls already come with a run. Start one yourself for work nobody asked for in the moment, such as a schedule.',
      }),
    )
    .input(
      z.object({
        channelId: z.uuid(),
        threadId: z.uuid().optional(),
        title: z.string().trim().min(1).max(200).optional(),
      }),
    )
    .output(Run)
    .handler(async ({ input, context }) => {
      if (context.actor.kind !== 'bot')
        throw new ORPCError('FORBIDDEN', { message: 'Only bots have runs' });
      const channel = await requireChannel(context.db, input.channelId, context.actor.id);
      requireJoined(channel);
      if (input.threadId) await requireThreadRoot(context.db, input.threadId, channel.id);
      if (await runLimitReached(context.db, context.actor.id))
        throw new ORPCError('TOO_MANY_REQUESTS', {
          message: 'This bot is already running as many runs as it may',
          data: { quota: 'concurrentRuns' },
        });
      const runId = await startRun(context.db, {
        botId: context.actor.id,
        workspaceId: channel.workspaceId,
        anchor: { channelId: channel.id, threadId: input.threadId ?? null },
        requestedBy: null,
        title: input.title ?? null,
      });
      const run = await findRun(context.db, runId);
      await announce(context, run);
      const [found] = await withSteps(context.db, [run]);
      return found!;
    }),

  update: authenticated
    .meta(
      openapi({
        method: 'PATCH',
        path: '/runs/{runId}',
        summary: 'Update your run',
        description:
          'Set status waiting with waitingUntil while you wait for a person; you get run.wait_expired if nobody answers. detached: true keeps the run going after you ack the event that started it.',
      }),
    )
    .input(
      RunId.extend({
        title: z.string().trim().min(1).max(200).nullable().optional(),
        status: z.enum(['working', 'waiting', 'completed', 'failed', 'cancelled']).optional(),
        waitingUntil: z.coerce.date().optional(),
        visible: z.boolean().optional(),
        detached: z.boolean().optional(),
        usage: Usage.optional(),
      }),
    )
    .output(Run)
    .handler(async ({ input, context }) => {
      const run = await requireOwnRun(context, input.runId);
      requireGoing(run);
      if (input.status === 'waiting' && !input.waitingUntil)
        throw new ORPCError('BAD_REQUEST', { message: 'Say how long to wait with waitingUntil' });
      if (input.waitingUntil && input.waitingUntil.getTime() > Date.now() + maximumWait)
        throw new ORPCError('BAD_REQUEST', { message: 'Wait at most seven days' });
      const ending = input.status !== undefined && isEnded(input.status);
      await context.db
        .update(table)
        .set({
          ...(input.title !== undefined && { title: input.title }),
          ...(input.status && { status: input.status }),
          ...(input.status === 'waiting'
            ? { waitingUntil: input.waitingUntil }
            : input.status && { waitingUntil: null }),
          ...(input.visible !== undefined && { visible: input.visible }),
          ...(input.detached !== undefined && { detached: input.detached }),
          ...(input.usage && { usage: { ...run.usage, ...input.usage } as JsonObject }),
          ...(ending && { endedAt: new Date() }),
          lastActiveAt: new Date(),
        })
        .where(eq(table.id, run.id));
      if (ending)
        await context.db
          .update(runSteps)
          .set({ status: input.status === 'completed' ? 'done' : 'failed', endedAt: new Date() })
          .where(and(eq(runSteps.runId, run.id), eq(runSteps.status, 'running')));
      await announce(context, run);
      const [found] = await withSteps(context.db, [await findRun(context.db, run.id)]);
      return found!;
    }),

  addStep: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/runs/{runId}/steps',
        summary: 'Show a step of your run',
        description: 'Steps still running are marked done when you add the next one.',
      }),
    )
    .input(
      RunId.extend({
        label: z.string().trim().min(1).max(200),
        detail: z.string().max(2000).optional(),
      }),
    )
    .output(Step)
    .handler(async ({ input, context }) => {
      const run = await requireOwnRun(context, input.runId);
      requireGoing(run);
      const step = await context.db.transaction(async (tx) => {
        await tx.execute(sql`select 1 from ${table} where ${table.id} = ${run.id} for update`);
        const [last] = await tx
          .select({ position: max(runSteps.position) })
          .from(runSteps)
          .where(eq(runSteps.runId, run.id));
        const position = (last?.position ?? -1) + 1;
        if (position >= 100)
          throw new ORPCError('BAD_REQUEST', { message: 'Runs show up to 100 steps' });
        await tx
          .update(runSteps)
          .set({ status: 'done', endedAt: new Date() })
          .where(and(eq(runSteps.runId, run.id), eq(runSteps.status, 'running')));
        const [created] = await tx
          .insert(runSteps)
          .values({ runId: run.id, label: input.label, detail: input.detail ?? null, position })
          .returning();
        await tx.update(table).set({ lastActiveAt: new Date() }).where(eq(table.id, run.id));
        return created!;
      });
      await announce(context, run);
      return step;
    }),

  updateStep: authenticated
    .meta(
      openapi({ method: 'PATCH', path: '/runs/{runId}/steps/{stepId}', summary: 'Update a step' }),
    )
    .input(
      RunId.extend({
        stepId: z.uuid(),
        label: z.string().trim().min(1).max(200).optional(),
        status: z.enum(['running', 'done', 'failed']).optional(),
        detail: z.string().max(2000).nullable().optional(),
      }),
    )
    .output(Step)
    .handler(async ({ input, context }) => {
      const run = await requireOwnRun(context, input.runId);
      const [step] = await context.db
        .update(runSteps)
        .set({
          ...(input.label && { label: input.label }),
          ...(input.detail !== undefined && { detail: input.detail }),
          ...(input.status && {
            status: input.status,
            endedAt: input.status === 'running' ? null : new Date(),
          }),
        })
        .where(and(eq(runSteps.id, input.stepId), eq(runSteps.runId, run.id)))
        .returning();
      if (!step) throw new ORPCError('NOT_FOUND');
      await announce(context, run);
      return step;
    }),

  cancel: authenticated
    .meta(
      openapi({
        method: 'POST',
        path: '/runs/{runId}/cancel',
        summary: 'Ask a bot to stop',
        description:
          'The person who asked, channel managers and admins can stop a run. The bot gets cancel right away; if it does not end the run within a minute, the run is marked cancelled.',
      }),
    )
    .input(RunId)
    .output(Run)
    .handler(async ({ input, context }) => {
      const run = await findRun(context.db, input.runId);
      const channel = await requireChannel(context.db, run.channelId, context.actor.id);
      if (run.requestedBy !== context.actor.id && !isManager(channel))
        throw new ORPCError('FORBIDDEN', {
          message: 'Only the person who asked or an admin can stop this',
        });
      requireGoing(run);
      const [requested] = await context.db
        .update(table)
        .set({ cancelRequestedAt: new Date() })
        .where(and(eq(table.id, run.id), isNull(table.cancelRequestedAt)))
        .returning({ id: table.id });
      if (requested) {
        await context.bots.cancel(run.botId, run.id);
        await context.bots.enqueue([
          {
            botId: run.botId,
            type: 'run.cancelled',
            data: { runId: run.id },
            actorId: context.actor.id,
            priority: true,
          },
        ]);
        await announce(context, run);
      }
      const [found] = await withSteps(context.db, [await findRun(context.db, run.id)]);
      return found!;
    }),
};
