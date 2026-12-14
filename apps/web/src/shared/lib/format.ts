const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

const fullTimestamp = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'short' });
const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

export const formatTime = (value: Date) => time.format(value);
export const formatTimestamp = (value: Date) => fullTimestamp.format(value);

export const formatClock = (value: Date) =>
  time
    .formatToParts(value)
    .filter((part) => part.type === 'hour' || part.type === 'minute' || part.type === 'literal')
    .map((part) => part.value)
    .join('')
    .trim();

const relativeSteps: [Intl.RelativeTimeFormatUnit, number][] = [
  ['second', 60],
  ['minute', 60],
  ['hour', 24],
  ['day', 7],
  ['week', 4.35],
  ['month', 12],
  ['year', Number.POSITIVE_INFINITY],
];

export function formatRelative(value: Date, now = Date.now()) {
  let amount = (value.getTime() - now) / 1000;
  if (Math.abs(amount) < 45) return 'just now';
  for (const [unit, size] of relativeSteps) {
    if (Math.abs(amount) < size) return relative.format(Math.round(amount), unit);
    amount /= size;
  }
  return relative.format(Math.round(amount), 'year');
}
export const formatDay = (value: Date) => day.format(value);
export const formatDate = (value: Date) => date.format(value);

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('');
}

const units = ['B', 'KB', 'MB', 'GB'];

export function formatBytes(bytes: number) {
  const exponent = Math.min(Math.floor(Math.log(Math.max(bytes, 1)) / Math.log(1024)), 3);
  const value = bytes / 1024 ** exponent;
  return `${value.toFixed(exponent === 0 || value >= 10 ? 0 : 1)} ${units[exponent]}`;
}

const dueThisYear = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const dueOtherYear = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export function formatDueDate(value: string) {
  const [year, month, dayOfMonth] = value.split('-').map(Number) as [number, number, number];
  const due = new Date(year, month - 1, dayOfMonth);
  return (year === new Date().getFullYear() ? dueThisYear : dueOtherYear).format(due);
}

export function isOverdue(value: string) {
  const today = new Date();
  const local = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  return value < local;
}

export function localTime(timeZone: string, now = new Date()) {
  const time = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  }).format(now);
  const offsetOf = (zone: string | undefined) => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
    }).formatToParts(now);
    const value = (type: string) => Number(parts.find((part) => part.type === type)!.value);
    return Date.UTC(
      value('year'),
      value('month') - 1,
      value('day'),
      value('hour'),
      value('minute'),
    );
  };
  const hours = Math.round((offsetOf(timeZone) - offsetOf(undefined)) / 360_000) / 10;
  const difference = hours === 0 ? null : `${Math.abs(hours)}h ${hours > 0 ? 'ahead' : 'behind'}`;
  return { time, difference };
}
