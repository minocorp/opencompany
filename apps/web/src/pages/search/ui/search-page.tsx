import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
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
import { ChannelPlace } from '@/entities/channel';
import { DocumentIcon, documentTitle, useDocumentPlace } from '@/entities/document';
import { useMembers } from '@/entities/member';
import { messageSearch, type Message } from '@/entities/message';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { formatDate, useDocumentTitle } from '@/shared/lib';
import { MessagePreview } from '@/widgets/message-preview';
import { PageHeader } from '@/widgets/page-header';
import { pageSearchQuery, searchQuery } from '../api/search.ts';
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
  useDocumentTitle(query ? `Search: ${query}` : 'Search', workspace.name);
  const navigate = useNavigate();
  const [draft, setDraft] = useState(query);
  const members = useMembers(workspace.id);
  const documentPlace = useDocumentPlace(workspace.id);
  const results = useInfiniteQuery(searchQuery(workspace.id, query));
  const list = useRef<HTMLDivElement>(null);
  const pages = useQuery(pageSearchQuery(workspace.id, query));
  const messages = results.data?.pages.flat() ?? [];
  const matchedPages = pages.data ?? [];
  useHighlight(list, query, [results.data, pages.data]);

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
      search: messageSearch(message),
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
            aria-label="Search messages and pages"
            placeholder="Search messages and pages"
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
              <EmptyTitle>Search messages and pages</EmptyTitle>
              <EmptyDescription>
                Find messages in every channel you can see and every page in the workspace. Every
                word you type must match.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : results.isPending || pages.isPending ? (
          <div className="flex justify-center p-6">
            <Spinner />
          </div>
        ) : messages.length === 0 && matchedPages.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No results</EmptyTitle>
              <EmptyDescription>Nothing matches “{query}”.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <>
            {matchedPages.length > 0 && (
              <section aria-label="Pages" className="mx-auto grid max-w-3xl gap-0.5 px-2 pb-2">
                <h2 className="px-2 py-1 text-xs font-medium text-muted-foreground">Pages</h2>
                {matchedPages.map((page) => (
                  <Link
                    key={page.id}
                    to="/$workspace/doc/$documentId"
                    params={{ workspace: workspace.slug, documentId: page.id }}
                    className="grid gap-0.5 rounded-md px-2 py-1.5 hover:bg-muted/50"
                  >
                    <span className="flex items-center gap-2 text-sm font-medium">
                      <DocumentIcon document={page} />
                      <span className="truncate">{documentTitle(page)}</span>
                    </span>
                    {page.snippet && (
                      <span className="line-clamp-2 pl-6 text-sm text-muted-foreground">
                        {page.snippet}
                      </span>
                    )}
                  </Link>
                ))}
                {messages.length > 0 && (
                  <h2 className="border-t px-2 pt-3 pb-1 text-xs font-medium text-muted-foreground">
                    Messages
                  </h2>
                )}
              </section>
            )}
            {messages.map((message) => {
              return (
                <MessagePreview
                  key={message.id}
                  message={message}
                  members={members.byId}
                  onOpen={() => open(message)}
                  place={
                    <>
                      <ChannelPlace
                        channelId={message.channelId}
                        workspaceId={workspace.id}
                        viewerId={viewer.id}
                        nameOf={nameOf}
                        attachedPlace={documentPlace}
                      />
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
