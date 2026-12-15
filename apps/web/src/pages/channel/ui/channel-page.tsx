import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@opencompany/ui/components/empty';
import { Spinner } from '@opencompany/ui/components/spinner';
import { channelLabel, channelPlace, channelQuery } from '@/entities/channel';
import { useMembers } from '@/entities/member';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { errorMessage, orpc } from '@/shared/api';
import { Conversation } from '@/widgets/conversation';
import { ChannelHeader } from './channel-header.tsx';
import { useDocumentTitle } from '@/shared/lib';
import { BotHome, BotStarterNotice, useBotHome } from '@/features/bot-ui';
import { HomeTabs } from './home-tabs.tsx';

export function ChannelPage({
  workspace,
  viewer,
  channelId,
  threadId,
  messageId,
  tab,
}: {
  workspace: Workspace;
  viewer: Viewer;
  channelId: string;
  threadId: string | undefined;
  messageId: string | undefined;
  tab: 'home' | undefined;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const members = useMembers(workspace.id);
  const channel = useQuery(channelQuery(channelId));
  const others =
    channel.data?.kind === 'direct'
      ? channel.data.participantIds.filter((userId) => userId !== viewer.id)
      : [];
  const botId =
    others.length === 1 && members.byId.get(others[0]!)?.kind === 'bot' ? others[0]! : null;
  const home = useBotHome(workspace.id, botId);
  useDocumentTitle(
    channel.data &&
      channelPlace(
        channel.data,
        viewer.id,
        (userId) => members.byId.get(userId)?.name ?? 'Unknown',
      ),
    workspace.name,
  );
  const join = useMutation(
    orpc.channels.join.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.channels.key() }),
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );

  if (channel.isPending) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );
  }
  if (channel.isError) {
    return (
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyTitle>Channel not found</EmptyTitle>
          <EmptyDescription>It may be private or no longer exist.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  const current = channel.data;
  if (current.kind === 'issue' && current.name)
    return (
      <Navigate
        to="/$workspace/issue/$identifier"
        params={{ workspace: workspace.slug, identifier: current.name }}
        search={{
          ...(threadId && { thread: threadId }),
          ...(messageId && { message: messageId }),
        }}
        replace
      />
    );
  if (current.kind === 'document' && current.name)
    return (
      <Navigate
        to="/$workspace/doc/$documentId"
        params={{ workspace: workspace.slug, documentId: current.name }}
        search={{ comments: 'open' }}
        replace
      />
    );
  const nameOf = (userId: string) => members.byId.get(userId)?.name ?? 'Unknown';
  const label = channelLabel(current, viewer.id, nameOf);
  const direct = current.kind === 'direct';
  const tabs = botId && home && <HomeTabs workspace={workspace} channelId={channelId} tab={tab} />;
  const header = (
    <ChannelHeader
      channel={current}
      label={label}
      workspace={workspace}
      viewerId={viewer.id}
      peer={
        direct && current.participantIds.length === 2
          ? members.byId.get(current.participantIds.find((id) => id !== viewer.id) ?? '')
          : undefined
      }
      tabs={tabs}
    />
  );

  if (botId && home && tab === 'home')
    return (
      <div className="flex h-full min-h-0 flex-col">
        {header}
        <div className="min-h-0 flex-1 overflow-auto">
          <BotHome botId={botId} resourceUri={home} name={label} />
        </div>
      </div>
    );

  return (
    <Conversation
      key={channelId}
      workspace={workspace}
      viewer={viewer}
      channel={current}
      header={header}
      intro={
        <div className="px-4 pt-8 pb-4">
          <h2 className="text-2xl font-semibold">{direct ? label : `#${label}`}</h2>
          <p className="text-sm text-muted-foreground">
            {direct
              ? 'This is the beginning of your conversation.'
              : `This is the very beginning of #${label}.`}
          </p>
          {direct && current.createdBy && members.byId.get(current.createdBy)?.kind === 'bot' && (
            <BotStarterNotice workspaceId={workspace.id} botId={current.createdBy} />
          )}
        </div>
      }
      placeholder={direct ? `Message ${label}` : `Message #${label}`}
      canPost={current.joined && !current.archivedAt}
      unavailable={
        current.archivedAt ? (
          <p className="p-3 text-center text-sm text-muted-foreground">This channel is archived.</p>
        ) : (
          <div className="flex items-center justify-between gap-3 p-3">
            <p className="text-sm text-muted-foreground">You are viewing #{label}.</p>
            <Button size="sm" disabled={join.isPending} onClick={() => join.mutate({ channelId })}>
              Join channel
            </Button>
          </div>
        )
      }
      threadId={threadId}
      focusMessageId={messageId}
      onOpenThread={(id) =>
        void navigate({
          to: '/$workspace/c/$channelId',
          params: { workspace: workspace.slug, channelId },
          search: id ? { thread: id } : {},
        })
      }
    />
  );
}
