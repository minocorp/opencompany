import { lastDayOf, todayString, type Cycle } from '@/entities/cycle';

const width = 640;
const height = 160;

const dayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

function daysOf(cycle: Cycle) {
  const days: string[] = [];
  const [year, month, day] = cycle.startsOn.split('-').map(Number) as [number, number, number];
  const last = dayKey(lastDayOf(cycle));
  for (let cursor = new Date(year, month - 1, day); ; cursor.setDate(cursor.getDate() + 1)) {
    days.push(dayKey(cursor));
    if (days.at(-1)! >= last) return days;
  }
}

const shortDay = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

export function BurnUpChart({ cycle }: { cycle: Cycle }) {
  const days = daysOf(cycle);
  const today = todayString();
  const known = days.filter((day) => day <= today);
  const points = known.map((day) => {
    const point = cycle.history.filter((entry) => entry.date <= day).at(-1);
    return { day, scope: point?.scope ?? 0, completed: point?.completed ?? 0 };
  });
  const top = Math.max(1, ...points.map(({ scope }) => scope));
  const step = width / Math.max(days.length - 1, 1);
  const x = (index: number) => index * step;
  const y = (value: number) => (1 - value / top) * height;
  const line = (key: 'scope' | 'completed') =>
    points.map((point, index) => `${index === 0 ? 'M' : 'L'}${x(index)},${y(point[key])}`).join('');
  const area =
    points.length > 0
      ? `${line('completed')}L${x(points.length - 1)},${y(0)}L${x(0)},${y(0)}Z`
      : '';
  const first = days[0]!;
  const last = days.at(-1)!;
  const label = (day: string) => {
    const [year, month, date] = day.split('-').map(Number) as [number, number, number];
    return shortDay.format(new Date(year, month - 1, date));
  };
  const ticks = [...new Set([0, Math.round(top / 2), top])];
  const end = points.at(-1);
  const at = (value: number) => ({
    left: `${(x(points.length - 1) / width) * 100}%`,
    top: `${(y(value) / height) * 100}%`,
  });

  return (
    <figure className="grid gap-2 text-2xs text-muted-foreground tabular-nums">
      <div className="grid grid-cols-[auto_1fr] gap-x-2">
        <div className="relative w-6">
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute right-0 -translate-y-1/2"
              style={{ top: `${(y(tick) / height) * 100}%` }}
            >
              {tick}
            </span>
          ))}
        </div>
        <div className="relative h-36">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            preserveAspectRatio="none"
            role="img"
            aria-label={`Burn-up: ${end?.completed ?? 0} of ${end?.scope ?? 0} issues done`}
            className="absolute inset-0 size-full overflow-visible"
          >
            {ticks.map((tick) => (
              <line
                key={tick}
                x1={0}
                x2={width}
                y1={y(tick)}
                y2={y(tick)}
                className="stroke-border"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {points.length > 0 && (
              <>
                <path d={area} className="fill-primary/10" />
                <path
                  d={line('scope')}
                  fill="none"
                  className="stroke-muted-foreground"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                  vectorEffect="non-scaling-stroke"
                />
                <path
                  d={line('completed')}
                  fill="none"
                  className="stroke-primary"
                  strokeWidth="2"
                  vectorEffect="non-scaling-stroke"
                />
              </>
            )}
          </svg>
          {end && (
            <>
              <span
                aria-hidden
                className="absolute size-1.5 -translate-1/2 rounded-full bg-muted-foreground"
                style={at(end.scope)}
              />
              <span
                aria-hidden
                className="absolute size-2 -translate-1/2 rounded-full bg-primary"
                style={at(end.completed)}
              />
            </>
          )}
        </div>
        <div className="col-start-2 flex justify-between">
          <span>{label(first)}</span>
          <span>{label(last)}</span>
        </div>
        <figcaption className="col-start-2 mt-2 flex gap-4 text-xs">
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="h-0.5 w-3 bg-primary" /> Completed
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="h-0 w-3 border-t border-dashed border-muted-foreground" />
            Scope
          </span>
        </figcaption>
      </div>
    </figure>
  );
}
