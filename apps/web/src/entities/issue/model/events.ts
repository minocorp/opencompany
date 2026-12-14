import { orpc, type EventHandler } from '@/shared/api';

export const handleIssueEvent: EventHandler = (event, { queryClient }) => {
  if (event.type === 'team.created' || event.type === 'team.updated') {
    void queryClient.invalidateQueries({ queryKey: orpc.teams.key() });
    return;
  }
  if (event.type === 'label.created' || event.type === 'label.deleted') {
    void queryClient.invalidateQueries({ queryKey: orpc.labels.key() });
    if (event.type === 'label.deleted')
      void queryClient.invalidateQueries({ queryKey: orpc.issues.key() });
    return;
  }
  if (
    event.type === 'issue.created' ||
    event.type === 'issue.updated' ||
    event.type === 'issue.deleted'
  )
    void queryClient.invalidateQueries({ queryKey: orpc.issues.key() });
};
