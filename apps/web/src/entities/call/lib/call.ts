export const callLinkUrl = (code: string) => `${location.origin}/call/${code}`;

export function callDuration(startedAt: Date, endedAt: Date | null, now = new Date()) {
  const minutes = Math.max(
    1,
    Math.round(((endedAt ?? now).getTime() - startedAt.getTime()) / 60_000),
  );
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
