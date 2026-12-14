const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

export const formatTime = (value: Date) => time.format(value);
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
