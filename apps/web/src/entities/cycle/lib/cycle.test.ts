import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { countdownOf, phaseOf } from './cycle.ts';

vi.mock('@/shared/lib', () => import('../../../shared/lib/format.ts'));

const zone = process.env['TZ'];
afterEach(() => {
  process.env['TZ'] = zone;
  vi.useRealTimers();
});

const cycle = { startsOn: '2026-03-02', endsOn: '2026-03-16', closedAt: null };

describe('phaseOf', () => {
  it('uses the local date, not the UTC one', () => {
    process.env['TZ'] = 'Asia/Seoul';
    vi.useFakeTimers({ now: new Date('2026-03-01T16:30:00Z') });
    expect(phaseOf(cycle)).toBe('current');
    process.env['TZ'] = 'America/Los_Angeles';
    vi.useFakeTimers({ now: new Date('2026-03-16T01:00:00Z') });
    expect(phaseOf(cycle)).toBe('current');
  });
});

describe('countdownOf', () => {
  it('counts days until an upcoming cycle starts', () => {
    expect(countdownOf(cycle, '2026-02-27')).toEqual({ label: 'Starts in', days: 3 });
  });

  it('counts days until the current cycle ends', () => {
    expect(countdownOf(cycle, '2026-03-02')).toEqual({ label: 'Days left', days: 14 });
    expect(countdownOf(cycle, '2026-03-15')).toEqual({ label: 'Days left', days: 1 });
  });

  it('has nothing to count for a past or closed cycle', () => {
    expect(countdownOf(cycle, '2026-03-16')).toBeNull();
    expect(countdownOf({ ...cycle, closedAt: new Date() }, '2026-03-05')).toBeNull();
  });

  it('counts calendar days across a daylight saving change', () => {
    expect(countdownOf({ ...cycle, startsOn: '2026-03-09' }, '2026-03-07')).toEqual({
      label: 'Starts in',
      days: 2,
    });
  });
});
