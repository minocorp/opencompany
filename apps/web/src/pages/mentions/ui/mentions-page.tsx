import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { AtSignIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@opencompany/ui/components/empty';
import { ChannelPlace } from '@/entities/channel';
import { useDocumentPlace } from '@/entities/document';
import { useMembers } from '@/entities/member';
import { mentionsQuery, type Mention } from '@/entities/mention';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { orpc } from '@/shared/api';
import { MessagePreview } from '@/widgets/message-preview';
import { PageHeader } from '@/widgets/page-header';

export function MentionsPage({ workspace, viewer }: { workspace: Workspace; viewer: Viewer }) {
  const [status, setStatus] = useState<'unread' | 'all'>('unread');
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const members = useMembers(workspace.id);
  const documentPlace = useDocumentPlace(workspace.id);
  const { data: mentions = [], isPending } = useQuery(mentionsQuery(workspace.id, status));
  const markRead = useMutation(
    orpc.mentions.markRead.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.mentions.list.key() }),
    }),
  );
  const nameOf = (userId: string) => members.byId.get(userId)?.name ?? 'Unknown';
  const unread = mentions.filter((mention) => !mention.readAt).map(({ message }) => message.id);

  async function open({ message, readAt }: Mention) {
    if (!readAt) markRead.mutate({ messageIds: [message.id] });
    await navigate({
      to: '/$workspace/c/$channelId',
      params: { workspace: workspace.slug, channelId: message.channelId },
      search: message.threadId ? { thread: message.threadId } : {},
    });
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Mentions">
        <div className="flex gap-1">
          {(['unread', 'all'] as const).map((value) => (
            <Button
              key={value}
              size="sm"
              variant={status === value ? 'secondary' : 'ghost'}
              aria-pressed={status === value}
              onClick={() => setStatus(value)}
            >
              {value === 'unread' ? 'Unread' : 'All'}
            </Button>
          ))}
          <Button
            size="sm"
            variant="outline"
            disabled={unread.length === 0}
            onClick={() => markRead.mutate({ messageIds: unread.slice(0, 100) })}
          >
            Mark all read
          </Button>
        </div>
      </PageHeader>
      <div className="flex-1 overflow-y-auto py-2">
        {!isPending && mentions.length === 0 && (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <AtSignIcon />
              </EmptyMedia>
              <EmptyTitle>{status === 'unread' ? 'All caught up' : 'No mentions yet'}</EmptyTitle>
              <EmptyDescription>Messages that mention you show up here.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
        {mentions.map((mention) => {
          return (
            <MessagePreview
              key={mention.message.id}
              message={mention.message}
              members={members.byId}
              unread={!mention.readAt}
              onOpen={() => void open(mention)}
              place={
                <>
                  <ChannelPlace
                    channelId={mention.message.channelId}
                    workspaceId={workspace.id}
                    viewerId={viewer.id}
                    nameOf={nameOf}
                    attachedPlace={documentPlace}
                  />
                  {mention.message.threadId && ' · thread'}
                </>
              }
            />
          );
        })}
      </div>
    </div>
  );
}
