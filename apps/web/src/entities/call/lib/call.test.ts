import { describe, expect, it } from 'vite-plus/test';
import { callOutcome, formatElapsed } from './call.ts';

describe('callOutcome', () => {
  const caller = 'caller';
  const callee = 'callee';
  const direct = (live: boolean, joinedIds: string[]) => ({
    live,
    startedBy: caller,
    joinedIds,
    direct: true,
  });

  it('rings a direct call until someone else joins', () => {
    expect(callOutcome(direct(true, [caller]), caller)).toBe('calling');
    expect(callOutcome(direct(true, [caller]), callee)).toBe('ringing');
    expect(callOutcome(direct(true, [caller, callee]), callee)).toBe('live');
  });

  it('calls a direct call nobody answered missed, or unanswered for the caller', () => {
    expect(callOutcome(direct(false, [caller]), callee)).toBe('missed');
    expect(callOutcome(direct(false, [caller]), caller)).toBe('unanswered');
    expect(callOutcome(direct(false, [caller, callee]), callee)).toBe('ended');
  });

  it('never rings in a channel', () => {
    expect(callOutcome({ ...direct(true, [caller]), direct: false }, callee)).toBe('live');
    expect(callOutcome({ ...direct(false, [caller]), direct: false }, callee)).toBe('ended');
  });
});

describe('formatElapsed', () => {
  it('reads like a clock', () => {
    expect(formatElapsed(0)).toBe('0:00');
    expect(formatElapsed(65_000)).toBe('1:05');
    expect(formatElapsed(3_723_000)).toBe('1:02:03');
    expect(formatElapsed(-5000)).toBe('0:00');
  });
});
