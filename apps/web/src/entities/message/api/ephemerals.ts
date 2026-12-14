import { orpc, type Outputs } from '@/shared/api';

export type Ephemeral = Outputs['ephemerals']['list'][number];

export const ephemeralsQuery = (channelId: string) =>
  orpc.ephemerals.list.queryOptions({ input: { channelId } });
