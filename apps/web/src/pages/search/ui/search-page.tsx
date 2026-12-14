import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { SearchIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@opencompany/ui/components/empty';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@opencompany/ui/components/input-group';
import { Spinner } from '@opencompany/ui/components/spinner';
import { channelPlace, channelsQuery } from '@/entities/channel';
import { useMembers } from '@/entities/member';
import type { Message } from '@/entities/message';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { formatDate } from '@/shared/lib';
import { MessagePreview } from '@/widgets/message-preview';
import { PageHeader } from '@/widgets/page-header';
import { searchQuery } from '../api/search.ts';
import { useHighlight } from '../lib/highlight.ts';

const typingDelay = 250;

export function SearchPage({
  workspace,
  viewer,
  query,
}: {
  workspace: Workspace;
  viewer: Viewer;
  query: string;
}) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState(query);
  const members = useMembers(workspace.id);
  const { data: channels = [] } = useQuery(channelsQuery(workspace.id));
  const results = useInfiniteQuery(searchQuery(workspace.id, query));
  const list = useRef<HTMLDivElement>(null);
  const messages = results.data?.pages.flat() ?? [];
  useHighlight(list, query, results.data);

  useEffect(() => {
    const next = draft.trim();
    if (next === query) return;
    const timer = setTimeout(
      () =>
        void navigate({
          to: '/$workspace/search',
          params: { workspace: workspace.slug },
          search: next ? { q: next } : {},
          replace: true,
        }),
      typingDelay,
    );
    return () => clearTimeout(timer);
  }, [draft, query, navigate, workspace.slug]);

  const nameOf = (userId: string) => members.byId.get(userId)?.name ?? 'Unknown';
  const open = (message: Message) =>
    void navigate({
      to: '/$workspace/c/$channelId',
      params: { workspace: workspace.slug, channelId: message.channelId },
      search: message.threadId ? { thread: message.threadId } : {},
    });

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Search" />
      <div className="border-b p-3">
        <InputGroup className="mx-auto max-w-2xl">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="Search messages"
            placeholder="Search messages"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            ref={(input) => input?.focus()}
          />
        </InputGroup>
      </div>
      <div ref={list} className="flex-1 overflow-y-auto py-2">
        {!query ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SearchIcon />
              </EmptyMedia>
              <EmptyTitle>Search messages</EmptyTitle>
              <EmptyDescription>
                Find messages in every channel you can see. Every word you type must match.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : results.isPending ? (
          <div className="flex justify-center p-6">
            <Spinner />
          </div>
        ) : messages.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No results</EmptyTitle>
              <EmptyDescription>Nothing matches “{query}”.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <>
            {messages.map((message) => {
              const channel = channels.find((item) => item.id === message.channelId);
              return (
                <MessagePreview
                  key={message.id}
                  message={message}
                  members={members.byId}
                  onOpen={() => open(message)}
                  place={
                    <>
                      {channel ? channelPlace(channel, viewer.id, nameOf) : 'Channel'}
                      {message.threadId && ' · thread'} · {formatDate(message.createdAt)}
                    </>
                  }
                />
              );
            })}
            {results.hasNextPage && (
              <div className="flex justify-center p-3">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={results.isFetchingNextPage}
                  onClick={() => void results.fetchNextPage()}
                >
                  Show more
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
