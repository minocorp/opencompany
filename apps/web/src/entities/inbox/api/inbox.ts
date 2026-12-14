import { orpc, type Outputs } from '@/shared/api';

export type InboxItem = Outputs['inbox']['list'][number];

export const inboxQuery = (workspaceId: string, status: 'unread' | 'all') =>
  orpc.inbox.list.queryOptions({ input: { workspaceId, status, limit: 100 } });

export const inboxUnreadQuery = (workspaceId: string) =>
  orpc.inbox.unreadCount.queryOptions({ input: { workspaceId } });
