import { useMutation, useQueryClient } from '@tanstack/react-query';
import { EyeIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Spinner } from '@opencompany/ui/components/spinner';
import { BotBadge, MemberAvatar, UserAvatar, type Member } from '@/entities/member';
import { ephemeralsQuery, MessageBody, MessageView, type Ephemeral } from '@/entities/message';
import { useMessageRenderers } from '@/features/rich-text';
import { errorMessage, orpc } from '@/shared/api';
import { dismissInvocation, type PendingInvocation } from '../model/invocations.ts';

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
        ephemeral.invocation && (
          <>
            You used <span className="font-mono">/{ephemeral.invocation.name}</span>
          </>
        )
      }
      avatar={botAvatar(author)}
      author={<BotAuthor member={author} fallback="Bot" />}
      body={<MessageBody body={ephemeral.body} {...renderers} />}
      footer={<Privately onDismiss={() => dismiss.mutate({ ephemeralId: ephemeral.id })} />}
    />
  );
}

export function InvocationRow({
  invocation,
  members,
}: {
  invocation: PendingInvocation;
  members: Map<string, Member>;
}) {
  const bot = members.get(invocation.botId);
  const name = bot?.name ?? 'The bot';
  const text =
    invocation.state === 'working'
      ? `${name} is working on it…`
      : invocation.state === 'offline'
        ? `${name} is offline. It gets the command when it’s back.`
        : `${name} didn’t respond.`;
  return (
    <MessageView
      message={{ createdAt: invocation.startedAt, editedAt: null, deletedAt: null }}
      preface={
        <>
          You used <span className="font-mono">/{invocation.name}</span>
        </>
      }
      avatar={botAvatar(bot)}
      author={<BotAuthor member={bot} fallback="Bot" />}
      body={
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          {invocation.state === 'working' && <Spinner className="size-3.5" />}
          {text}
        </p>
      }
      footer={
        invocation.state !== 'working' && (
          <Privately onDismiss={() => dismissInvocation(invocation.id)} />
        )
      }
    />
  );
}
