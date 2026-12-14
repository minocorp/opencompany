import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { Badge } from '@opencompany/ui/components/badge';
import { Button } from '@opencompany/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@opencompany/ui/components/dialog';
import { Field, FieldDescription, FieldLabel } from '@opencompany/ui/components/field';
import { avatarUrl, UserAvatar } from '@/entities/member';
import { errorMessage, orpc, type Outputs } from '@/shared/api';
import { useAppForm } from '@/shared/form';
import { CopyField, PhotoField } from '@/shared/ui';
import { ConfirmButton } from './confirm-button.tsx';

type Bot = Outputs['bots']['create'];
type Details = Outputs['bots']['get'];
type Escalation = Details['pendingEscalations'][number];

const Limit = z.string().trim().regex(/^\d*$/, 'Enter a whole number or leave it empty');

const Schema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(100),
  description: z.string().trim().max(500),
  webhookUrl: z.union([
    z.literal(''),
    z.url({ protocol: /^https?$/, error: 'Enter an http(s) URL' }),
  ]),
  apiCallsPerDay: Limit,
  concurrentRuns: Limit,
  voiceMinutesPerDay: Limit,
});

const limitOf = (value: string) => (value.trim() === '' ? null : Number(value));

const shownLimit = (value: number | null) => (value === null ? '' : String(value));

const surfaceNames = {
  slash: 'Slash command',
  message_action: 'Message menu',
  issue_action: 'Issue menu',
  ui: 'Buttons',
  app: 'Apps',
  voice: 'Calls',
  mcp: 'MCP',
} as const;

export function BotSettingsDialog({ bot, onClose }: { bot: Bot | null; onClose: () => void }) {
  return (
    <Dialog open={bot !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        {bot && <BotSettings botId={bot.id} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function BotSettings({ botId, onClose }: { botId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const details = orpc.bots.get.queryOptions({ input: { botId } });
  const { data: bot } = useQuery(details);
  const store = (updated: Details) => {
    queryClient.setQueryData(details.queryKey, updated);
    void queryClient.invalidateQueries({ queryKey: orpc.bots.list.key() });
  };
  const options = {
    onSuccess: store,
    onError: (error: unknown) => toast.error(errorMessage(error)),
  };
  const setAvatar = useMutation(orpc.bots.setAvatar.mutationOptions(options));
  const removeAvatar = useMutation(orpc.bots.removeAvatar.mutationOptions(options));
  const regenerate = useMutation(orpc.bots.regenerateSecret.mutationOptions(options));
  const review = useMutation(orpc.bots.manifest.review.mutationOptions(options));
  const update = useMutation(orpc.bots.update.mutationOptions({ onSuccess: store }));

  if (!bot) return null;
  return (
    <BotForm
      bot={bot}
      onSave={async (value) => {
        try {
          await update.mutateAsync({
            botId,
            name: value.name,
            description: value.description,
            webhookUrl: value.webhookUrl || null,
            limits: {
              apiCallsPerDay: limitOf(value.apiCallsPerDay),
              concurrentRuns: limitOf(value.concurrentRuns),
              voiceMinutesPerDay: limitOf(value.voiceMinutesPerDay),
            },
          });
          onClose();
        } catch (error) {
          toast.error(errorMessage(error));
        }
      }}
      photo={
        <PhotoField
          preview={
            <UserAvatar
              name={bot.name}
              kind="bot"
              src={avatarUrl(bot.id, bot.avatarId)}
              className="size-16 text-base"
            />
          }
          hasPhoto={Boolean(bot.avatarId)}
          busy={setAvatar.isPending || removeAvatar.isPending}
          onUpload={(file) => setAvatar.mutate({ botId, file })}
          onRemove={() => removeAvatar.mutate({ botId })}
        />
      }
      secret={
        bot.webhookSecret && (
          <Field>
            <FieldLabel>Signing secret</FieldLabel>
            <div className="flex gap-2">
              <CopyField value={bot.webhookSecret} label="Signing secret" />
              <ConfirmButton
                label="Replace"
                title="Replace the signing secret?"
                description="Requests are signed with the new secret right away. Update the bot before it rejects them."
                confirm="Replace secret"
                onConfirm={() => regenerate.mutate({ botId })}
              />
            </div>
            <FieldDescription>
              Check the OpenCompany-Signature header: v1 is the HMAC-SHA256 of “t.body”.
            </FieldDescription>
          </Field>
        )
      }
      review={
        bot.pending && (
          <PendingManifest
            version={bot.pending.version}
            escalations={bot.pendingEscalations}
            busy={review.isPending}
            onDecide={(decision) => review.mutate({ botId, manifestId: bot.pending!.id, decision })}
          />
        )
      }
      deliveries={<Deliveries botId={botId} />}
      usage={<Usage botId={botId} />}
    />
  );
}

function describe(escalation: Escalation) {
  switch (escalation.kind) {
    case 'scope':
      return `Use ${escalation.scope}`;
    case 'subscription':
      return `Watch ${escalation.subscription.type} in ${escalation.subscription.scope.replace('_', ' ')}`;
    case 'resource':
      return `Show the app ${escalation.uri}`;
    case 'domain':
      return `Let ${escalation.uri} reach ${escalation.domain}`;
  }
}

function PendingManifest({
  version,
  escalations,
  busy,
  onDecide,
}: {
  version: number;
  escalations: Escalation[];
  busy: boolean;
  onDecide: (decision: 'approve' | 'reject') => void;
}) {
  return (
    <Field className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3">
      <FieldLabel>Version {version} asks for more access</FieldLabel>
      <ul className="grid list-disc gap-1 pl-5 text-sm">
        {escalations.map((escalation) => (
          <li key={JSON.stringify(escalation)}>{describe(escalation)}</li>
        ))}
      </ul>
      <FieldDescription>
        The bot keeps running on the version you approved until you decide.
      </FieldDescription>
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={busy} onClick={() => onDecide('approve')}>
          Approve
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => onDecide('reject')}
        >
          Reject
        </Button>
      </div>
    </Field>
  );
}

function Deliveries({ botId }: { botId: string }) {
  const queryClient = useQueryClient();
  const summary = orpc.bots.deliveries.summary.queryOptions({ input: { botId } });
  const { data } = useQuery(summary);
  const refresh = {
    onSuccess: () => queryClient.invalidateQueries({ queryKey: summary.queryKey }),
    onError: (error: unknown) => toast.error(errorMessage(error)),
  };
  const retry = useMutation(orpc.bots.deliveries.retry.mutationOptions(refresh));
  const discard = useMutation(orpc.bots.deliveries.discard.mutationOptions(refresh));
  if (!data) return null;
  return (
    <Field>
      <FieldLabel>Events</FieldLabel>
      <FieldDescription>
        {data.connections.length > 0
          ? `Connected ${data.connections.length === 1 ? 'once' : `${data.connections.length} times`}`
          : 'Not connected'}
        {' · '}
        {data.pending} waiting · {data.leased} in progress
      </FieldDescription>
      {data.failed.length > 0 && (
        <ul className="grid gap-1 text-sm">
          {data.failed.map((delivery) => (
            <li key={delivery.id} className="flex items-center gap-2">
              <span className="font-mono text-xs">{delivery.type}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                {delivery.failure ?? 'Failed'}
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => retry.mutate({ botId, deliveryId: delivery.id })}
              >
                Retry
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => discard.mutate({ botId, deliveryId: delivery.id })}
              >
                Drop
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Field>
  );
}

const compact = new Intl.NumberFormat('en', { notation: 'compact' });

const hours = (seconds: number) =>
  seconds < 3600 ? `${Math.round(seconds / 60)} min` : `${(seconds / 3600).toFixed(1)} h`;

function Usage({ botId }: { botId: string }) {
  const { data: days } = useQuery(orpc.bots.usage.queryOptions({ input: { botId, days: 14 } }));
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

function BotForm({
  bot,
  photo,
  secret,
  review,
  deliveries,
  usage,
  onSave,
}: {
  bot: Details;
  photo: ReactNode;
  secret: ReactNode;
  review: ReactNode;
  deliveries: ReactNode;
  usage: ReactNode;
  onSave: (value: z.infer<typeof Schema>) => Promise<void>;
}) {
  const form = useAppForm({
    defaultValues: {
      name: bot.name,
      description: bot.description,
      webhookUrl: bot.webhookUrl ?? '',
      apiCallsPerDay: shownLimit(bot.limits.apiCallsPerDay),
      concurrentRuns: shownLimit(bot.limits.concurrentRuns),
      voiceMinutesPerDay: shownLimit(bot.limits.voiceMinutesPerDay),
    } as z.infer<typeof Schema>,
    validators: { onSubmit: Schema },
    onSubmit: ({ value }) => onSave(value),
  });
  const tools = bot.manifest?.manifest.tools ?? [];
  const scopes = bot.manifest?.manifest.scopes ?? [];

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          {bot.name}
          <Badge variant={bot.online ? 'default' : 'outline'}>
            {bot.online ? 'Online' : 'Offline'}
          </Badge>
        </DialogTitle>
        <DialogDescription>
          How the bot looks, what it may do and where it gets its work.
        </DialogDescription>
      </DialogHeader>
      {review}
      {photo}
      <form.AppField name="name">
        {(field) => <field.TextField label="Name" autoComplete="off" />}
      </form.AppField>
      <form.AppField name="description">
        {(field) => <field.TextField label="Description" />}
      </form.AppField>
      <form.AppField name="webhookUrl">
        {(field) => (
          <field.TextField
            label="Webhook URL"
            placeholder="https://"
            description="Events and tool calls are posted here while the bot has no live connection."
          />
        )}
      </form.AppField>
      {secret}
      <Field>
        <FieldLabel>Tools</FieldLabel>
        {tools.length === 0 ? (
          <FieldDescription>
            None yet. The bot lists them in its manifest with PUT /api/bots/{'{botId}'}/manifest.
          </FieldDescription>
        ) : (
          <ul className="grid gap-1 text-sm">
            {tools.map((tool) => (
              <li key={tool.name} className="flex gap-2">
                <span className="font-medium">
                  {tool.surfaces.includes('slash') ? `/${tool.name}` : tool.name}
                </span>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">
                  {tool.description}
                </span>
                <span className="shrink-0 text-muted-foreground">
                  {tool.surfaces.map((surface) => surfaceNames[surface]).join(', ')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Field>
      {scopes.length > 0 && (
        <Field>
          <FieldLabel>Extra access</FieldLabel>
          <div className="flex flex-wrap gap-1">
            {scopes.map((scope) => (
              <Badge key={scope} variant="outline">
                {scope}
              </Badge>
            ))}
          </div>
        </Field>
      )}
      {deliveries}
      {usage}
      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-medium">Limits</legend>
        <p className="-mt-1 text-sm text-muted-foreground">Leave a limit empty for none.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <form.AppField name="apiCallsPerDay">
            {(field) => <field.TextField label="API calls a day" inputMode="numeric" />}
          </form.AppField>
          <form.AppField name="concurrentRuns">
            {(field) => <field.TextField label="Runs at once" inputMode="numeric" />}
          </form.AppField>
          <form.AppField name="voiceMinutesPerDay">
            {(field) => <field.TextField label="Call minutes a day" inputMode="numeric" />}
          </form.AppField>
        </div>
      </fieldset>
      <DialogFooter>
        <form.AppForm>
          <form.SubmitButton>Save</form.SubmitButton>
        </form.AppForm>
      </DialogFooter>
    </form>
  );
}
