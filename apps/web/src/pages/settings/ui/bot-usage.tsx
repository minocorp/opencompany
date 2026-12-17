import { useQuery } from '@tanstack/react-query';
import { FieldDescription, FieldLegend, FieldSet } from '@opencompany/ui/components/field';
import { orpc } from '@/shared/api';
import { Loading, LoadError } from '@/shared/ui';

const compact = new Intl.NumberFormat('en', { notation: 'compact' });

const hours = (seconds: number) =>
  seconds < 3600 ? `${Math.round(seconds / 60)} min` : `${(seconds / 3600).toFixed(1)} h`;

export function BotUsage({ botId }: { botId: string }) {
  const query = useQuery({
    ...orpc.bots.usage.queryOptions({ input: { botId, days: 14 } }),
    refetchOnMount: 'always',
  });
  const days = query.data;
  if (!days)
    return (
      <FieldSet className="gap-1.5">
        <FieldLegend variant="label" className="mb-0">
          Usage
        </FieldLegend>
        {query.isLoadingError ? (
          <LoadError className="p-2" onRetry={() => void query.refetch()} />
        ) : (
          <Loading className="h-32" />
        )}
      </FieldSet>
    );
  const today = days.at(-1);
  const total = days.reduce(
    (sum, day) => ({
      apiCalls: sum.apiCalls + day.apiCalls,
      events: sum.events + day.events,
      runs: sum.runs + day.runs,
      runSeconds: sum.runSeconds + day.runSeconds,
      tokens: sum.tokens + day.inputTokens + day.outputTokens,
      costUsd: sum.costUsd + day.costUsd,
      voiceSeconds: sum.voiceSeconds + day.voiceSeconds,
    }),
    { apiCalls: 0, events: 0, runs: 0, runSeconds: 0, tokens: 0, costUsd: 0, voiceSeconds: 0 },
  );
  const rows = [
    ['API calls', compact.format(today?.apiCalls ?? 0), compact.format(total.apiCalls)],
    ['Events', compact.format(today?.events ?? 0), compact.format(total.events)],
    [
      'Runs',
      compact.format(today?.runs ?? 0),
      `${compact.format(total.runs)} · ${hours(total.runSeconds)}`,
    ],
    [
      'LLM tokens',
      compact.format((today?.inputTokens ?? 0) + (today?.outputTokens ?? 0)),
      compact.format(total.tokens),
    ],
    ['LLM cost', `$${(today?.costUsd ?? 0).toFixed(2)}`, `$${total.costUsd.toFixed(2)}`],
    ['In calls', hours(today?.voiceSeconds ?? 0), hours(total.voiceSeconds)],
  ];
  return (
    <FieldSet className="gap-1.5">
      <FieldLegend variant="label" className="mb-0">
        Usage
      </FieldLegend>
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="py-1 pr-3 font-normal">
              What
            </th>
            <th scope="col" className="py-1 pr-3 font-normal">
              Today (UTC)
            </th>
            <th scope="col" className="py-1 font-normal">
              14 days
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, day, fortnight]) => (
            <tr key={label}>
              <th scope="row" className="py-1 pr-3 text-left font-normal text-muted-foreground">
                {label}
              </th>
              <td className="py-1 pr-3 tabular-nums">{day}</td>
              <td className="py-1 tabular-nums">{fortnight}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <FieldDescription>
        LLM tokens and cost appear when the bot reports them on its runs.
      </FieldDescription>
    </FieldSet>
  );
}
