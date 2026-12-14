import { orpc, type Outputs } from '@/shared/api';

export type Run = Outputs['runs']['get'];

export const runsQuery = (channelId: string) =>
  orpc.runs.list.queryOptions({ input: { channelId } });
