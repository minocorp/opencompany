import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { Member } from '@/entities/member';
import { ephemeralsQuery, type Message } from '@/entities/message';
import type { ActivityItem } from '../lib/rows.ts';
import { usePendingCalls } from '../model/pending-calls.ts';
import { EphemeralRow, PendingCallRow } from './ephemeral-row.tsx';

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
  const pendingCalls = usePendingCalls(channelId, threadId);
  const { id, slug } = workspace;

  return useMemo((): ActivityItem[] => {
    const answered = new Set(
      [...messages, ...ephemerals].flatMap((item) => (item.toolUse ? [item.toolUse.id] : [])),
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
      ...pendingCalls
        .filter((call) => !answered.has(call.id))
        .map((call) => ({
          id: `call-${call.id}`,
          createdAt: call.startedAt,
          bare: true,
          content: (
            <PendingCallRow
              call={call}
              members={members}
              workspace={{ id, slug }}
              viewerId={viewerId}
            />
          ),
        })),
    ].toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }, [ephemerals, pendingCalls, messages, members, id, slug, viewerId, threadId]);
}
