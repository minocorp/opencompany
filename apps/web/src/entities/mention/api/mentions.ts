import { orpc, type Outputs } from '@/shared/api';

export type Mention = Outputs['mentions']['list'][number];

export const mentionsQuery = (workspaceId: string, status: 'unread' | 'all') =>
  orpc.mentions.list.queryOptions({ input: { workspaceId, status, limit: 100 } });
