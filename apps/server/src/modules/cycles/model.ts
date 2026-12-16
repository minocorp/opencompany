import { and, asc, eq, gt, inArray, isNull, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  cycles,
  issueActivities,
  issues,
  issueStatuses,
  teams,
  type CycleProgress,
} from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { Emit } from '../../events/log.ts';
import { addDays, daysBetween, today } from '../../lib/dates.ts';

const upcomingCycles = 3;

const Progress = z.object({
  scope: z.number().int(),
  started: z.number().int(),
  completed: z.number().int(),
});

export const Cycle = z.object({
  id: z.uuid(),
  teamId: z.uuid(),
  number: z.number().int(),
  startsOn: z.iso.date(),
  endsOn: z.iso.date(),
  closedAt: z.date().nullable(),
  ...Progress.shape,
  history: z.array(Progress.extend({ date: z.iso.date() })),
});

export type Cycle = z.infer<typeof Cycle>;

const unfinished = ['backlog', 'unstarted', 'started'] as const;

function countWhere(condition: string) {
  return sql<number>`(
    select count(*) from issues
    join issue_statuses on issue_statuses.id = issues.status_id
    where issues.cycle_id = cycles.id and ${sql.raw(condition)}
  )`.mapWith(Number);
}

const cycleColumns = {
  id: cycles.id,
  teamId: cycles.teamId,
  number: cycles.number,
  startsOn: cycles.startsOn,
  endsOn: cycles.endsOn,
  closedAt: cycles.closedAt,
  scope: countWhere(`issue_statuses.category <> 'canceled'`),
  started: countWhere(`issue_statuses.category = 'started'`),
  completed: countWhere(`issue_statuses.category = 'completed'`),
  history: cycles.history,
};

function settled(cycle: Cycle): Cycle {
  const final = cycle.closedAt ? cycle.history.at(-1) : undefined;
  return final
    ? { ...cycle, scope: final.scope, started: final.started, completed: final.completed }
    : cycle;
}

export async function listCycles(db: Database, where: { teamId: string } | { cycleId: string }) {
  const rows = await db
    .select(cycleColumns)
    .from(cycles)
    .where('teamId' in where ? eq(cycles.teamId, where.teamId) : eq(cycles.id, where.cycleId))
    .orderBy(asc(cycles.number));
  return rows.map(settled);
}

async function progressOf(tx: Database, cycleId: string) {
  const [progress] = await tx
    .select({
      scope: cycleColumns.scope,
      started: cycleColumns.started,
      completed: cycleColumns.completed,
    })
    .from(cycles)
    .where(eq(cycles.id, cycleId));
  return progress!;
}

async function recordProgress(tx: Database, cycleId: string, date: string) {
  const [cycle] = await tx
    .select({ startsOn: cycles.startsOn, history: cycles.history })
    .from(cycles)
    .where(eq(cycles.id, cycleId));
  if (!cycle) return;
  const day = date < cycle.startsOn ? cycle.startsOn : date;
  const entry: CycleProgress = { date: day, ...(await progressOf(tx, cycleId)) };
  const history = [...cycle.history.filter((point) => point.date !== day), entry].toSorted(
    (left, right) => left.date.localeCompare(right.date),
  );
  await tx.update(cycles).set({ history }).where(eq(cycles.id, cycleId));
}

export async function touchCycles(tx: Database, cycleIds: (string | null)[], now = new Date()) {
  const ids = [...new Set(cycleIds.filter((id) => id !== null))];
  if (ids.length === 0) return;
  const open = await tx
    .select({ id: cycles.id })
    .from(cycles)
    .where(and(inArray(cycles.id, ids), isNull(cycles.closedAt)));
  for (const { id } of open) await recordProgress(tx, id, today(now));
}

export async function requireOpenCycle(tx: Database, teamId: string, cycleId: string) {
  const [cycle] = await tx
    .select({ id: cycles.id })
    .from(cycles)
    .where(and(eq(cycles.id, cycleId), eq(cycles.teamId, teamId), isNull(cycles.closedAt)));
  return cycle;
}

function firstStart(start: string, date: string, length: number) {
  const behind = daysBetween(start, date);
  return behind >= length ? addDays(start, Math.floor(behind / length) * length) : start;
}

/** Whether syncCycles has anything to do, so reading cycles can skip its locks. */
export async function cyclesBehind(db: Database, teamId: string, now = new Date()) {
  const [team] = await db
    .select({ cycleWeeks: teams.cycleWeeks })
    .from(teams)
    .where(eq(teams.id, teamId));
  if (!team?.cycleWeeks) return false;
  const date = today(now);
  const open = await db
    .select({ startsOn: cycles.startsOn, endsOn: cycles.endsOn, history: cycles.history })
    .from(cycles)
    .where(and(eq(cycles.teamId, teamId), isNull(cycles.closedAt)));
  const ahead = open.filter((cycle) => cycle.endsOn > date);
  return (
    ahead.length < upcomingCycles ||
    ahead.length < open.length ||
    ahead.some(
      (cycle) => cycle.startsOn <= date && !cycle.history.some((point) => point.date === date),
    )
  );
}

export async function syncCycles(tx: Database, emit: Emit, teamId: string, now = new Date()) {
  const [team] = await tx
    .select({
      workspaceId: teams.workspaceId,
      cycleWeeks: teams.cycleWeeks,
      cyclesStartOn: teams.cyclesStartOn,
    })
    .from(teams)
    .where(eq(teams.id, teamId))
    .for('update');
  if (!team?.cycleWeeks || !team.cyclesStartOn) return;

  const date = today(now);
  const length = team.cycleWeeks * 7;
  const existing = await tx
    .select({ number: cycles.number, endsOn: cycles.endsOn, closedAt: cycles.closedAt })
    .from(cycles)
    .where(eq(cycles.teamId, teamId))
    .orderBy(asc(cycles.number));
  const last = existing.at(-1);
  let ahead = existing.filter((cycle) => !cycle.closedAt && cycle.endsOn > date).length;
  let number = (last?.number ?? 0) + 1;
  const resume = last && last.endsOn > team.cyclesStartOn ? last.endsOn : team.cyclesStartOn;
  let start = firstStart(resume, date, length);
  let changed = false;
  for (; ahead < upcomingCycles; ahead += 1, number += 1) {
    const endsOn = addDays(start, length);
    await tx.insert(cycles).values({ teamId, number, startsOn: start, endsOn });
    start = endsOn;
    changed = true;
  }

  const [current] = await tx
    .select({ id: cycles.id, history: cycles.history })
    .from(cycles)
    .where(and(eq(cycles.teamId, teamId), lte(cycles.startsOn, date), gt(cycles.endsOn, date)));
  const ended = await tx
    .select({ id: cycles.id, endsOn: cycles.endsOn })
    .from(cycles)
    .where(and(eq(cycles.teamId, teamId), lte(cycles.endsOn, date), isNull(cycles.closedAt)))
    .orderBy(asc(cycles.number));
  for (const cycle of ended) {
    await recordProgress(tx, cycle.id, addDays(cycle.endsOn, -1));
    const carried = await tx
      .update(issues)
      .set({ cycleId: current?.id ?? null, updatedAt: now })
      .where(
        and(
          eq(issues.cycleId, cycle.id),
          inArray(
            issues.statusId,
            tx
              .select({ id: issueStatuses.id })
              .from(issueStatuses)
              .where(
                and(
                  eq(issueStatuses.teamId, teamId),
                  inArray(issueStatuses.category, [...unfinished]),
                ),
              ),
          ),
        ),
      )
      .returning({ id: issues.id });
    if (carried.length > 0)
      await tx.insert(issueActivities).values(
        carried.map(({ id }) => ({
          issueId: id,
          actorId: null,
          field: 'cycle' as const,
          from: cycle.id,
          to: current?.id ?? null,
        })),
      );
    await tx.update(cycles).set({ closedAt: now }).where(eq(cycles.id, cycle.id));
    changed = true;
  }

  if (current && (changed || !current.history.some((point) => point.date === date)))
    await recordProgress(tx, current.id, date);
  if (changed) emit(team.workspaceId, { type: 'cycle.changed', data: { teamId } });
}

export async function rescheduleCycles(
  tx: Database,
  teamId: string,
  weeks: number,
  now = new Date(),
) {
  const date = today(now);
  const future = await tx
    .select({ id: cycles.id })
    .from(cycles)
    .where(and(eq(cycles.teamId, teamId), gt(cycles.startsOn, date)))
    .orderBy(asc(cycles.number));
  const [current] = await tx
    .select({ endsOn: cycles.endsOn })
    .from(cycles)
    .where(and(eq(cycles.teamId, teamId), lte(cycles.startsOn, date), gt(cycles.endsOn, date)));
  if (!current) return;
  let start = current.endsOn;
  for (const { id } of future) {
    const endsOn = addDays(start, weeks * 7);
    await tx.update(cycles).set({ startsOn: start, endsOn }).where(eq(cycles.id, id));
    start = endsOn;
  }
}

export async function stopCycles(tx: Database, teamId: string, now = new Date()) {
  const date = today(now);
  await tx.delete(cycles).where(and(eq(cycles.teamId, teamId), gt(cycles.startsOn, date)));
  const open = await tx
    .select({ id: cycles.id })
    .from(cycles)
    .where(and(eq(cycles.teamId, teamId), isNull(cycles.closedAt)));
  for (const { id } of open) await recordProgress(tx, id, date);
  await tx
    .update(cycles)
    .set({ closedAt: now, endsOn: sql`least(${cycles.endsOn}, ${addDays(date, 1)}::date)` })
    .where(and(eq(cycles.teamId, teamId), isNull(cycles.closedAt)));
}
