import { orpc, type EventHandler } from '@/shared/api';

export const handleDocumentEvent: EventHandler = (event, { queryClient }) => {
  if (
    event.type !== 'document.created' &&
    event.type !== 'document.updated' &&
    event.type !== 'document.deleted'
  )
    return;
  void queryClient.invalidateQueries({ queryKey: orpc.documents.list.key() });
  if (event.type === 'document.updated' && event.data.fields.includes('content'))
    void queryClient.invalidateQueries({ queryKey: orpc.documents.versions.key() });
};
