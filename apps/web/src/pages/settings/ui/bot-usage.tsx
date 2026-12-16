import { useQuery } from '@tanstack/react-query';
import { Field, FieldDescription, FieldLabel } from '@opencompany/ui/components/field';
import { orpc } from '@/shared/api';

const compact = new Intl.NumberFormat('en', { notation: 'compact' });

const hours = (seconds: number) =>
  seconds < 3600 ? `${Math.round(seconds / 60)} min` : `${(seconds / 3600).toFixed(1)} h`;

export function BotUsage({ botId }: { botId: string }) {
  const { data: days } = useQuery({
    ...orpc.bots.usage.queryOptions({ input: { botId, days: 14 } }),
    refetchOnMount: 'always',
  });
  if (!days) return null;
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
    <Field>
      <FieldLabel>Usage</FieldLabel>
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr>
            <th className="font-normal">What</th>
            <th className="font-normal">Today (UTC)</th>
            <th className="font-normal">14 days</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, day, fortnight]) => (
            <tr key={label}>
              <td className="py-0.5 text-muted-foreground">{label}</td>
              <td className="tabular-nums">{day}</td>
              <td className="tabular-nums">{fortnight}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <FieldDescription>
        LLM tokens and cost appear when the bot reports them on its runs.
      </FieldDescription>
    </Field>
  );
}
