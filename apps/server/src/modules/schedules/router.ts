import { and, asc, count, eq } from 'drizzle-orm';
import { openapi } from '@orpc/openapi';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { schedules as table, type JsonObject } from '@opencompany/db/schema';
import { authenticated } from '../../orpc/base.ts';
import { cronOf, nextRunOf } from '../../bots/schedules.ts';

const perBot = 100;

const Schedule = z.object({
  id: z.uuid(),
  name: z.string(),
  cron: z.string().nullable(),
  timeZone: z.string(),
  payload: z.record(z.string(), z.json()),
  nextRunAt: z.date().nullable(),
  lastRunAt: z.date().nullable(),
  createdAt: z.date(),
});

const columns = {
  id: table.id,
  name: table.name,
  cron: table.cron,
  timeZone: table.timeZone,
  payload: table.payload,
  nextRunAt: table.nextRunAt,
  lastRunAt: table.lastRunAt,
  createdAt: table.createdAt,
};

const Name = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_.-]{0,63}$/, 'Use 1–64 lowercase letters, digits, _ . or -');

const TimeZone = z.string().refine((zone) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}, 'Unknown time zone');

const SetInput = z
  .object({
    name: Name,
    cron: z.string().max(100).optional(),
    at: z.coerce.date().optional(),
    timeZone: TimeZone.default('UTC'),
    payload: z.record(z.string(), z.json()).default({}),
  })
  .refine((input) => (input.cron === undefined) !== (input.at === undefined), {
    message: 'Give either cron or at',
  });

function requireBot(actor: { id: string; kind: string }) {
  if (actor.kind !== 'bot')
    throw new ORPCError('FORBIDDEN', { message: 'Only bots have schedules' });
  return actor.id;
}

function firstRun(input: z.infer<typeof SetInput>, now: Date) {
  if (input.at) {
    if (input.at <= now)
      throw new ORPCError('BAD_REQUEST', { message: 'at must be in the future' });
    return input.at;
  }
  try {
    cronOf(input.cron!, input.timeZone);
  } catch (error) {
    throw new ORPCError('BAD_REQUEST', {
      message: `Invalid cron: ${error instanceof Error ? error.message : 'unreadable'}`,
    });
  }
  const next = nextRunOf({ cron: input.cron!, timeZone: input.timeZone }, now);
  if (!next) throw new ORPCError('BAD_REQUEST', { message: 'This cron never runs' });
  return next;
}

export const schedules = {
  set: authenticated
    .meta(
      openapi({
        method: 'PUT',
        path: '/schedules/{name}',
        summary: 'Create or replace one of your schedules',
        description:
          'You get a schedule.fired event with the payload at each time. cron has five fields (minute hour day month weekday) read in timeZone; at fires once.',
      }),
    )
    .input(SetInput)
    .output(Schedule)
    .handler(async ({ input, context }) => {
      const botId = requireBot(context.actor);
      const nextRunAt = firstRun(input, new Date());
      return context.db.transaction(async (tx) => {
        const [existing] = await tx
          .select({ id: table.id })
          .from(table)
          .where(and(eq(table.botId, botId), eq(table.name, input.name)));
        if (!existing) {
          const [owned] = await tx
            .select({ total: count() })
            .from(table)
            .where(eq(table.botId, botId));
          if ((owned?.total ?? 0) >= perBot)
            throw new ORPCError('BAD_REQUEST', { message: `A bot can have ${perBot} schedules` });
        }
        const values = {
          cron: input.cron ?? null,
          timeZone: input.timeZone,
          payload: input.payload as JsonObject,
          nextRunAt,
        };
        const [saved] = await tx
          .insert(table)
          .values({ botId, name: input.name, ...values })
          .onConflictDoUpdate({ target: [table.botId, table.name], set: values })
          .returning(columns);
        return saved!;
      });
    }),

  list: authenticated
    .meta(openapi({ method: 'GET', path: '/schedules', summary: 'List your schedules' }))
    .input(z.object({}).default({}))
    .output(z.array(Schedule))
    .handler(async ({ context }) => {
      const botId = requireBot(context.actor);
      return context.db
        .select(columns)
        .from(table)
        .where(eq(table.botId, botId))
        .orderBy(asc(table.name));
    }),

  delete: authenticated
    .meta(
      openapi({
        method: 'DELETE',
        path: '/schedules/{name}',
        summary: 'Delete one of your schedules',
      }),
    )
    .input(z.object({ name: Name }))
    .output(z.void())
    .handler(async ({ input, context }) => {
      const botId = requireBot(context.actor);
      const removed = await context.db
        .delete(table)
        .where(and(eq(table.botId, botId), eq(table.name, input.name)))
        .returning({ id: table.id });
      if (removed.length === 0) throw new ORPCError('NOT_FOUND');
    }),
};
