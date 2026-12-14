export const clearAfterChoices = [
  { value: 'never', label: "Don't clear" },
  { value: '30m', label: '30 minutes' },
  { value: '1h', label: '1 hour' },
  { value: '4h', label: '4 hours' },
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'This week' },
] as const;

export type ClearAfter = (typeof clearAfterChoices)[number]['value'];

const minutes = (count: number, now: Date) => new Date(now.getTime() + count * 60_000);

function endOfDay(now: Date, daysAhead = 0) {
  const end = new Date(now);
  end.setDate(end.getDate() + daysAhead);
  end.setHours(23, 59, 59, 999);
  return end;
}

export function expiryOf(choice: ClearAfter, now = new Date()) {
  switch (choice) {
    case 'never':
      return null;
    case '30m':
      return minutes(30, now);
    case '1h':
      return minutes(60, now);
    case '4h':
      return minutes(240, now);
    case 'today':
      return endOfDay(now);
    case 'week':
      return endOfDay(now, (7 - now.getDay()) % 7);
  }
}
