import { useQuery } from '@tanstack/react-query';
import { unknownBot } from '@/entities/member';
import { RunCard, runsQuery } from '@/entities/run';
import type { RowContext } from './message-row.tsx';

export function RunStrip({
  channelId,
  threadId,
  context,
}: {
  channelId: string;
  threadId: string | null;
  context: RowContext;
}) {
  const { data: runs = [] } = useQuery(runsQuery(channelId));
  const going = runs.filter(
    (run) => run.endedAt === null && (threadId === null || run.threadId === threadId),
  );
  if (going.length === 0) return null;
  return (
    <div className="grid gap-1.5 pb-1">
      {going.map((run) => (
        <RunCard
          key={run.id}
          run={run}
          botName={context.members.get(run.botId)?.name ?? unknownBot}
          canStop={run.requestedBy === context.viewerId || context.canModerate}
        />
      ))}
    </div>
  );
}
