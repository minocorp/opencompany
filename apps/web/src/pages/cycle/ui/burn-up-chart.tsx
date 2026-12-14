import { lastDayOf, todayString, type Cycle } from '@/entities/cycle';

const width = 640;
const height = 160;
const padding = { top: 12, right: 8, bottom: 22, left: 28 };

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
  const step = (width - padding.left - padding.right) / Math.max(days.length - 1, 1);
  const x = (index: number) => padding.left + index * step;
  const y = (value: number) =>
    padding.top + (1 - value / top) * (height - padding.top - padding.bottom);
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

  return (
    <figure className="grid gap-2">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Burn-up: ${points.at(-1)?.completed ?? 0} of ${points.at(-1)?.scope ?? 0} issues done`}
        className="w-full"
      >
        {[...new Set([0, Math.round(top / 2), top])].map((tick) => (
          <g key={tick}>
            <line
              x1={padding.left}
              x2={width - padding.right}
              y1={y(tick)}
              y2={y(tick)}
              className="stroke-border"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
            <text
              x={padding.left - 6}
              y={y(tick)}
              textAnchor="end"
              dominantBaseline="middle"
              className="fill-muted-foreground text-[10px]"
            >
              {tick}
            </text>
          </g>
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
            <circle
              cx={x(points.length - 1)}
              cy={y(points.at(-1)!.scope)}
              r="3"
              className="fill-muted-foreground"
            />
            <circle
              cx={x(points.length - 1)}
              cy={y(points.at(-1)!.completed)}
              r="3.5"
              className="fill-primary"
            />
          </>
        )}
        <text x={padding.left} y={height - 6} className="fill-muted-foreground text-[10px]">
          {label(first)}
        </text>
        <text
          x={width - padding.right}
          y={height - 6}
          textAnchor="end"
          className="fill-muted-foreground text-[10px]"
        >
          {label(last)}
        </text>
      </svg>
      <figcaption className="flex gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-0.5 w-3 bg-primary" /> Completed
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-0 w-3 border-t border-dashed border-muted-foreground" />
          Scope
        </span>
      </figcaption>
    </figure>
  );
}
