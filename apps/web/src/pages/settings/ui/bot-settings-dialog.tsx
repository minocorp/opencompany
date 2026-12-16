import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { z } from 'zod';
import { Badge } from '@opencompany/ui/components/badge';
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
import { orpc, toastError, type Outputs } from '@/shared/api';
import { Name, useAppForm } from '@/shared/form';
import { CopyField, PhotoField } from '@/shared/ui';
import { BotDeliveries } from './bot-deliveries.tsx';
import { PendingManifest } from './bot-manifest-review.tsx';
import { BotUsage } from './bot-usage.tsx';
import { ConfirmButton } from './confirm-button.tsx';

type Bot = Outputs['bots']['create'];
type Details = Outputs['bots']['get'];

const Limit = z.string().trim().regex(/^\d*$/, 'Enter a whole number or leave it empty');

const Schema = z.object({
  name: Name('Enter a name'),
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
  const { data: bot } = useQuery({ ...details, refetchOnMount: 'always' });
  const store = (updated: Details) => {
    queryClient.setQueryData(details.queryKey, updated);
    void queryClient.invalidateQueries({ queryKey: orpc.bots.list.key() });
  };
  const options = {
    onSuccess: store,
    onError: toastError,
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
          toastError(error);
        }
      }}
      photo={
        <PhotoField
          preview={
            <UserAvatar
              name={bot.name}
              seed={bot.id}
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
      deliveries={<BotDeliveries botId={botId} />}
      usage={<BotUsage botId={botId} />}
    />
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
    <form.AppForm>
      <form.Form className="grid gap-4">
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
          <form.SubmitButton>Save</form.SubmitButton>
        </DialogFooter>
      </form.Form>
    </form.AppForm>
  );
}
