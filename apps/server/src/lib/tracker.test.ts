import { pino } from 'pino';
import { describe, expect, it } from 'vite-plus/test';
import { createTracker } from './tracker.ts';

describe('tracker', () => {
  it('leaves failed work to whoever awaits it and still goes idle', async () => {
    const unhandled: unknown[] = [];
    const record = (reason: unknown) => void unhandled.push(reason);
    process.on('unhandledRejection', record);
    try {
      const { track, idle } = createTracker(pino({ level: 'silent' }));
      const work = track(Promise.reject(new Error('The connection closed')));
      const settled = idle();
      await expect(work).rejects.toThrow('The connection closed');
      await expect(settled).resolves.toBeUndefined();
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', record);
    }
  });
});
