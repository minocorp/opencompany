const day = 24 * 60 * 60 * 1000;

export function today(now = new Date(), timeZone = 'UTC') {
  return now.toLocaleDateString('en-CA', { timeZone });
}

export function secondsUntilTomorrow(now = new Date()) {
  const tomorrow = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.ceil((tomorrow - now.getTime()) / 1000);
}

export function addDays(date: string, days: number) {
  return new Date(Date.parse(date) + days * day).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / day);
}

export function weekStart(date: string) {
  const weekday = new Date(Date.parse(date)).getUTCDay();
  return addDays(date, -((weekday + 6) % 7));
}
