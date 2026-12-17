export const callLinkUrl = (code: string) => `${location.origin}/call/${code}`;

export function callDuration(startedAt: Date, endedAt: Date | null) {
  const minutes = Math.max(
    1,
    Math.round(((endedAt ?? new Date()).getTime() - startedAt.getTime()) / 60_000),
  );
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** Time in a call as a clock: 4:05, or 1:02:03 past an hour. */
export function formatElapsed(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const two = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return hours > 0
    ? `${hours}:${two(minutes)}:${two(seconds % 60)}`
    : `${minutes}:${two(seconds % 60)}`;
}

export type CallOutcome = 'calling' | 'ringing' | 'live' | 'unanswered' | 'missed' | 'ended';

/**
 * How a call reads to one person. A direct call rings until someone other than the caller
 * joins; if nobody does, it was missed, or for the caller, unanswered.
 */
export function callOutcome(
  call: { live: boolean; startedBy: string | null; joinedIds: string[]; direct: boolean },
  viewerId: string,
): CallOutcome {
  const answered = !call.direct || call.joinedIds.some((id) => id !== call.startedBy);
  const mine = call.startedBy === viewerId;
  if (call.live) return answered ? 'live' : mine ? 'calling' : 'ringing';
  return answered ? 'ended' : mine ? 'unanswered' : 'missed';
}
