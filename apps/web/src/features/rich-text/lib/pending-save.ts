export function pendingSave(delay: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waiting: (() => void) | undefined;
  const cancel = () => {
    clearTimeout(timer);
    waiting = undefined;
  };
  const flush = () => {
    const save = waiting;
    cancel();
    save?.();
  };
  return {
    schedule(save: () => void) {
      cancel();
      waiting = save;
      timer = setTimeout(flush, delay);
    },
    flush,
    cancel,
  };
}
