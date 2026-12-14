import { orpc, type EventHandler } from '@/shared/api';

export const handleProjectEvent: EventHandler = (event, { queryClient }) => {
  if (event.type === 'project_update.created' || event.type === 'project_update.deleted')
    void queryClient.invalidateQueries({ queryKey: orpc.projectUpdates.key() });
  if (
    event.type.startsWith('project') ||
    event.type === 'issue.created' ||
    event.type === 'issue.updated' ||
    event.type === 'issue.deleted'
  )
    void queryClient.invalidateQueries({ queryKey: orpc.projects.key() });
  if (event.type === 'project.deleted')
    void queryClient.invalidateQueries({ queryKey: orpc.issues.key() });
};
