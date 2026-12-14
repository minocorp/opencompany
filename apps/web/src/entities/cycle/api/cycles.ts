import { orpc, type Outputs } from '@/shared/api';

export type Cycle = Outputs['cycles']['list'][number];

export const cyclesQuery = (teamId: string) => orpc.cycles.list.queryOptions({ input: { teamId } });
