import { orpc, type EventHandler } from '@/shared/api';

export const handleRunEvent: EventHandler = (event, { queryClient }) => {
  if (event.type !== 'run.updated') return;
  void queryClient.invalidateQueries({ queryKey: orpc.runs.key() });
};
