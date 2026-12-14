import type { Cycle } from '../api/cycles.ts';

export type CyclePhase = 'past' | 'current' | 'upcoming';

const dayFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

const asDate = (value: string) => {
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  return new Date(year, month - 1, day);
};

export function todayString(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

export const cycleName = (cycle: Pick<Cycle, 'number'>) => `Cycle ${cycle.number}`;

export function lastDayOf(cycle: Pick<Cycle, 'endsOn'>) {
  const end = asDate(cycle.endsOn);
  end.setDate(end.getDate() - 1);
  return end;
}

export function cycleRange(cycle: Pick<Cycle, 'startsOn' | 'endsOn'>) {
  return `${dayFormat.format(asDate(cycle.startsOn))} – ${dayFormat.format(lastDayOf(cycle))}`;
}

export function phaseOf(
  cycle: Pick<Cycle, 'startsOn' | 'endsOn' | 'closedAt'>,
  today = todayString(),
) {
  if (cycle.closedAt || cycle.endsOn <= today) return 'past';
  return cycle.startsOn <= today ? 'current' : 'upcoming';
}

export const percentDone = ({ scope, completed }: Pick<Cycle, 'scope' | 'completed'>) =>
  scope === 0 ? 0 : Math.round((completed / scope) * 100);
