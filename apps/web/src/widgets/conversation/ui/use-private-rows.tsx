import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { Member } from '@/entities/member';
import { ephemeralsQuery, type Message } from '@/entities/message';
import type { ActivityItem } from '../lib/rows.ts';
import { usePendingInvocations } from '../model/invocations.ts';
import { EphemeralRow, InvocationRow } from './ephemeral-row.tsx';

export function usePrivateRows({
  workspace,
  viewerId,
  channelId,
  threadId,
  members,
  messages,
  enabled,
}: {
  workspace: { id: string; slug: string };
  viewerId: string;
  channelId: string;
  threadId: string | null;
  members: Map<string, Member>;
  messages: Message[];
  enabled: boolean;
}) {
  const { data: ephemerals = [] } = useQuery({ ...ephemeralsQuery(channelId), enabled });
  const invocations = usePendingInvocations(channelId, threadId);
  const { id, slug } = workspace;

  return useMemo((): ActivityItem[] => {
    const answered = new Set(
      [...messages, ...ephemerals].flatMap((item) => (item.invocation ? [item.invocation.id] : [])),
    );
    return [
      ...ephemerals
        .filter((ephemeral) => ephemeral.threadId === threadId)
        .map((ephemeral) => ({
          id: `ephemeral-${ephemeral.id}`,
          createdAt: ephemeral.createdAt,
          bare: true,
          content: (
            <EphemeralRow
              ephemeral={ephemeral}
              members={members}
              workspace={{ id, slug }}
              viewerId={viewerId}
            />
          ),
        })),
      ...invocations
        .filter((invocation) => !answered.has(invocation.id))
        .map((invocation) => ({
          id: `invocation-${invocation.id}`,
          createdAt: invocation.startedAt,
          bare: true,
          content: <InvocationRow invocation={invocation} members={members} />,
        })),
    ].toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }, [ephemerals, invocations, messages, members, id, slug, viewerId, threadId]);
}
