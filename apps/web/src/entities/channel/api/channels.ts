import { orpc, type Outputs } from '@/shared/api';

export type Channel = Outputs['channels']['get'];

export const channelsQuery = (workspaceId: string) =>
  orpc.channels.list.queryOptions({ input: { workspaceId } });

export const channelQuery = (channelId: string) =>
  orpc.channels.get.queryOptions({ input: { channelId } });
