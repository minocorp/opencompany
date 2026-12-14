import { useMutation, useQueryClient } from '@tanstack/react-query';
import { EyeIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Spinner } from '@opencompany/ui/components/spinner';
import { BotBadge, MemberAvatar, UserAvatar, type Member } from '@/entities/member';
import { ephemeralsQuery, MessageBody, MessageView, type Ephemeral } from '@/entities/message';
import { BotUi, isRenderable } from '@/features/bot-ui';
import { useMessageRenderers } from '@/features/rich-text';
import { errorMessage, orpc } from '@/shared/api';
import { dismissPendingCall, type PendingCall } from '../model/pending-calls.ts';

function BotAuthor({ member, fallback }: { member: Member | undefined; fallback: string }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1">
      <span className="truncate">{member?.name ?? fallback}</span>
      <BotBadge />
    </span>
  );
}

const botAvatar = (member: Member | undefined) =>
  member ? (
    <MemberAvatar member={member} className="size-8" />
  ) : (
    <UserAvatar name="?" kind="bot" className="size-8" />
  );

function Privately({ onDismiss }: { onDismiss: () => void }) {
  return (
    <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
      <EyeIcon className="size-3" />
      Only visible to you ·
      <button type="button" className="cursor-pointer hover:underline" onClick={onDismiss}>
        Dismiss
      </button>
    </p>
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
  const renderers = useMessageRenderers(workspace, viewerId);
  const dismiss = useMutation(
    orpc.ephemerals.dismiss.mutationOptions({
      onMutate: () =>
        queryClient.setQueryData(ephemeralsQuery(ephemeral.channelId).queryKey, (current) =>
          current?.filter(({ id }) => id !== ephemeral.id),
        ),
      onError: (error) => {
        toast.error(errorMessage(error));
        void queryClient.invalidateQueries({
          queryKey: ephemeralsQuery(ephemeral.channelId).queryKey,
        });
      },
    }),
  );
  const author = members.get(ephemeral.authorId);
  return (
    <MessageView
      message={{ createdAt: ephemeral.createdAt, editedAt: null, deletedAt: null }}
      preface={
        ephemeral.toolUse?.tool && (
          <>
            You used <span className="font-mono">/{ephemeral.toolUse.tool}</span>
          </>
        )
      }
      avatar={botAvatar(author)}
      author={<BotAuthor member={author} fallback="Bot" />}
      body={
        ephemeral.ui && isRenderable(ephemeral.ui) ? (
          <BotUi
            ui={ephemeral.ui}
            botId={ephemeral.authorId}
            workspaceId={workspace.id}
            source={{ messageId: ephemeral.id }}
            markdown={(text) => <MessageBody body={text} {...renderers} />}
          />
        ) : (
          <MessageBody body={ephemeral.body} {...renderers} />
        )
      }
      footer={<Privately onDismiss={() => dismiss.mutate({ ephemeralId: ephemeral.id })} />}
    />
  );
}

export function PendingCallRow({
  call,
  members,
}: {
  call: PendingCall;
  members: Map<string, Member>;
}) {
  const bot = members.get(call.botId);
  const name = bot?.name ?? 'The bot';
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
        <>
          You used <span className="font-mono">/{call.tool}</span>
        </>
      }
      avatar={botAvatar(bot)}
      author={<BotAuthor member={bot} fallback="Bot" />}
      body={
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          {call.state === 'working' && <Spinner className="size-3.5" />}
          {text}
        </p>
      }
      footer={
        call.state !== 'working' && <Privately onDismiss={() => dismissPendingCall(call.id)} />
      }
    />
  );
}
