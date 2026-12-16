import type { Logger } from './logger.ts';

export function createTracker(logger: Logger) {
  const pending = new Set<Promise<unknown>>();

  function track<Result>(work: Promise<Result>) {
    pending.add(work);
    const remove = () => pending.delete(work);
    void work.then(remove, remove);
    return work;
  }

  function safely(work: Promise<unknown>, message: string, context: Record<string, unknown> = {}) {
    return track(
      work.catch((error: unknown) => {
        logger.error({ err: error, ...context }, message);
      }),
    );
  }

  async function idle() {
    while (pending.size > 0) await Promise.allSettled(pending);
  }

  return { track, safely, idle };
}
