import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { orpc, type Outputs } from '@/shared/api';

export type Member = Outputs['members']['list'][number];

export const membersQuery = (workspaceId: string) =>
  orpc.members.list.queryOptions({ input: { workspaceId } });

export function useMembers(workspaceId: string) {
  const { data } = useQuery(membersQuery(workspaceId));
  return useMemo(() => {
    const list = data ?? [];
    return { list, byId: new Map(list.map((member) => [member.userId, member])) };
  }, [data]);
}
