import { useMutation, useQueryClient } from '@tanstack/react-query';
import { EyeIcon } from 'lucide-react';
import { Button } from '@opencompany/ui/components/button';
import { Spinner } from '@opencompany/ui/components/spinner';
import { unknownBot, type Member } from '@/entities/member';
import { ephemeralsQuery, MessageView, type Ephemeral } from '@/entities/message';
import { BotUi, isRenderable } from '@/features/bot-ui';
import { useBotMarkdown } from '@/features/rich-text';
import { orpc, toastError } from '@/shared/api';
import { dismissPendingCall, type PendingCall } from '../model/pending-calls.ts';
import { MessageAuthor, MessageAvatar } from './message-author.tsx';

function Privately({ tool, onDismiss }: { tool: string | null; onDismiss?: () => void }) {
  return (
    <span className="flex items-center gap-1.5">
      <EyeIcon className="size-4 shrink-0" />
      <span className="truncate">
        Only visible to you
        {tool && (
          <>
            {' · '}
            <span className="font-mono">/{tool}</span>
          </>
        )}
      </span>
      {onDismiss && (
        <Button variant="ghost" size="xs" className="ml-auto shrink-0" onClick={onDismiss}>
          Dismiss
        </Button>
      )}
    </span>
  );
}

export function EphemeralRow({
  ephemeral,
  members,
  workspace,
  viewerId,
}: {
  ephemeral: Ephemeral;
  members: Map<string, Member>;
  workspace: { id: string; slug: string };
  viewerId: string;
}) {
  const queryClient = useQueryClient();
  const markdown = useBotMarkdown(workspace, viewerId);
  const dismiss = useMutation(
    orpc.ephemerals.dismiss.mutationOptions({
      onMutate: () =>
        queryClient.setQueryData(ephemeralsQuery(ephemeral.channelId).queryKey, (current) =>
          current?.filter(({ id }) => id !== ephemeral.id),
        ),
      onError: (error) => {
        toastError(error);
        void queryClient.invalidateQueries({
          queryKey: ephemeralsQuery(ephemeral.channelId).queryKey,
        });
      },
    }),
  );
  const byline = {
    webhook: null,
    author: members.get(ephemeral.authorId),
    workspace,
    viewerId,
    missing: 'bot',
  } as const;
  return (
    <MessageView
      message={{ createdAt: ephemeral.createdAt, editedAt: null, deletedAt: null }}
      preface={
        <Privately
          tool={ephemeral.toolUse?.tool ?? null}
          onDismiss={() => dismiss.mutate({ ephemeralId: ephemeral.id })}
        />
      }
      avatar={<MessageAvatar {...byline} />}
      author={<MessageAuthor {...byline} />}
      body={
        ephemeral.ui && isRenderable(ephemeral.ui) ? (
          <BotUi
            ui={ephemeral.ui}
            botId={ephemeral.authorId}
            workspaceId={workspace.id}
            source={{ messageId: ephemeral.id }}
            markdown={markdown}
          />
        ) : (
          markdown(ephemeral.body)
        )
      }
    />
  );
}

export function PendingCallRow({
  call,
  members,
  workspace,
  viewerId,
}: {
  call: PendingCall;
  members: Map<string, Member>;
  workspace: { id: string; slug: string };
  viewerId: string;
}) {
  const bot = members.get(call.botId);
  const name = bot?.name ?? unknownBot;
  const byline = { webhook: null, author: bot, workspace, viewerId, missing: 'bot' } as const;
  const text =
    call.state === 'working'
      ? `${name} is working on it…`
      : call.state === 'offline'
        ? `${name} is offline. Try again once it’s back.`
        : `${name} didn’t respond.`;
  return (
    <MessageView
      message={{ createdAt: call.startedAt, editedAt: null, deletedAt: null }}
      preface={
        <Privately
          tool={call.tool}
          {...(call.state !== 'working' && { onDismiss: () => dismissPendingCall(call.id) })}
        />
      }
      avatar={<MessageAvatar {...byline} />}
      author={<MessageAuthor {...byline} />}
      body={
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          {call.state === 'working' && <Spinner />}
          {text}
        </p>
      }
    />
  );
}
