type Task = () => Promise<void> | void;

export type Lifecycle = ReturnType<typeof createLifecycle>;

export function createLifecycle() {
  const tasks: Task[] = [];
  let draining = false;

  return {
    get ready() {
      return !draining;
    },
    onShutdown(task: Task) {
      tasks.push(task);
    },
    async shutdown() {
      if (draining) return;
      draining = true;
      for (const task of tasks) await task();
    },
  };
}
