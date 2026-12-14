import { orpc, type EventHandler } from '@/shared/api';

export const handleCycleEvent: EventHandler = (event, { queryClient }) => {
  if (event.type === 'cycle.changed')
    void queryClient.invalidateQueries({ queryKey: orpc.issues.key() });
  if (
    event.type === 'cycle.changed' ||
    event.type === 'issue.created' ||
    event.type === 'issue.updated' ||
    event.type === 'issue.deleted'
  )
    void queryClient.invalidateQueries({ queryKey: orpc.cycles.key() });
};
