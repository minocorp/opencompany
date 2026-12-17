import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Badge } from '@opencompany/ui/components/badge';
import { Button } from '@opencompany/ui/components/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@opencompany/ui/components/dialog';
import {
  Field,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@opencompany/ui/components/field';
import { avatarUrl, UserAvatar } from '@/entities/member';
import { orpc, toastError, type Outputs } from '@/shared/api';
import { Name, useAppForm } from '@/shared/form';
import { CopyField, Loading, LoadError, PhotoField } from '@/shared/ui';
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
      <DialogContent className="flex flex-col sm:max-w-lg">
        {bot && <BotSettings bot={bot} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function BotHeader({ name, online }: { name: string; online?: boolean }) {
  return (
    <DialogHeader>
      <DialogTitle className="flex items-center gap-2">
        <span className="min-w-0 wrap-break-word">{name}</span>
        {online !== undefined && (
          <Badge variant={online ? 'success' : 'outline'}>{online ? 'Online' : 'Offline'}</Badge>
        )}
      </DialogTitle>
      <DialogDescription>
        How the bot looks, what it may do and where it gets its work.
      </DialogDescription>
    </DialogHeader>
  );
}

/** The header shows at once; the form takes its place once the bot's details arrive. */
function BotSettings({ bot, onClose }: { bot: Bot; onClose: () => void }) {
  const details = useQuery({
    ...orpc.bots.get.queryOptions({ input: { botId: bot.id } }),
    refetchOnMount: 'always',
  });
  if (!details.data)
    return (
      <>
        <BotHeader name={bot.name} />
        {details.isLoadingError ? (
          <LoadError className="min-h-64" onRetry={() => void details.refetch()} />
        ) : (
          <Loading className="min-h-64" />
        )}
      </>
    );
  return <BotForm bot={details.data} onClose={onClose} />;
}

/** Keeps the cached details and the bot list in step with what a mutation returned. */
function useStoreBot(botId: string) {
  const queryClient = useQueryClient();
  return {
    onSuccess: (updated: Details) => {
      queryClient.setQueryData(orpc.bots.get.queryOptions({ input: { botId } }).queryKey, updated);
      void queryClient.invalidateQueries({ queryKey: orpc.bots.list.key() });
    },
    onError: toastError,
  };
}

function BotForm({ bot, onClose }: { bot: Details; onClose: () => void }) {
  const store = useStoreBot(bot.id);
  const update = useMutation(orpc.bots.update.mutationOptions({ onSuccess: store.onSuccess }));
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
    onSubmit: async ({ value }) => {
      try {
        await update.mutateAsync({
          botId: bot.id,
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
    },
  });

  return (
    <form.AppForm>
      <form.Form className="flex min-h-0 flex-1 flex-col gap-4">
        <BotHeader name={bot.name} online={bot.online} />
        <div className="-mx-4 grid min-h-0 flex-1 gap-4 overflow-y-auto px-4">
          {bot.pending && <BotReview bot={bot} pending={bot.pending} />}
          <BotPhoto bot={bot} />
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
          {bot.webhookSecret && <BotSigningSecret botId={bot.id} secret={bot.webhookSecret} />}
          <BotTools manifest={bot.manifest} />
          <BotDeliveries botId={bot.id} />
          <BotUsage botId={bot.id} />
          <FieldSet className="gap-3">
            <FieldLegend variant="label" className="mb-0">
              Limits
            </FieldLegend>
            <FieldDescription>Leave a limit empty for none.</FieldDescription>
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
          </FieldSet>
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <form.SubmitButton>Save</form.SubmitButton>
        </DialogFooter>
      </form.Form>
    </form.AppForm>
  );
}

function BotPhoto({ bot }: { bot: Details }) {
  const store = useStoreBot(bot.id);
  const setAvatar = useMutation(orpc.bots.setAvatar.mutationOptions(store));
  const removeAvatar = useMutation(orpc.bots.removeAvatar.mutationOptions(store));
  return (
    <PhotoField
      preview={
        <UserAvatar
          name={bot.name}
          seed={bot.id}
          kind="bot"
          src={avatarUrl(bot.id, bot.avatarId)}
          size="2xl"
        />
      }
      hasPhoto={Boolean(bot.avatarId)}
      busy={setAvatar.isPending || removeAvatar.isPending}
      onUpload={(file) => setAvatar.mutate({ botId: bot.id, file })}
      onRemove={() => removeAvatar.mutate({ botId: bot.id })}
    />
  );
}

function BotSigningSecret({ botId, secret }: { botId: string; secret: string }) {
  const regenerate = useMutation(orpc.bots.regenerateSecret.mutationOptions(useStoreBot(botId)));
  return (
    <Field>
      <FieldLabel>Signing secret</FieldLabel>
      <div className="flex gap-2">
        <CopyField value={secret} label="Signing secret" />
        <ConfirmButton
          label="Replace"
          title="Replace the signing secret?"
          description="Requests are signed with the new secret right away. Update the bot before it rejects them."
          confirm="Replace secret"
          onConfirm={() => regenerate.mutateAsync({ botId })}
        />
      </div>
      <FieldDescription>
        Check the OpenCompany-Signature header: v1 is the HMAC-SHA256 of “t.body”.
      </FieldDescription>
    </Field>
  );
}

function BotReview({ bot, pending }: { bot: Details; pending: NonNullable<Details['pending']> }) {
  const review = useMutation(orpc.bots.manifest.review.mutationOptions(useStoreBot(bot.id)));
  return (
    <PendingManifest
      version={pending.version}
      escalations={bot.pendingEscalations}
      busy={review.isPending}
      onDecide={(decision) => review.mutate({ botId: bot.id, manifestId: pending.id, decision })}
    />
  );
}

function BotTools({ manifest }: { manifest: Details['manifest'] }) {
  const tools = manifest?.manifest.tools ?? [];
  const scopes = manifest?.manifest.scopes ?? [];
  return (
    <>
      <FieldSet className="gap-1.5">
        <FieldLegend variant="label" className="mb-0">
          Tools
        </FieldLegend>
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
      </FieldSet>
      {scopes.length > 0 && (
        <FieldSet className="gap-1.5">
          <FieldLegend variant="label" className="mb-0">
            Extra access
          </FieldLegend>
          <div className="flex flex-wrap gap-1">
            {scopes.map((scope) => (
              <Badge key={scope} variant="outline">
                {scope}
              </Badge>
            ))}
          </div>
        </FieldSet>
      )}
    </>
  );
}
