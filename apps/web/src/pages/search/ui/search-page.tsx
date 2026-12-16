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
import { ChannelPlace, useOpenChannel } from '@/entities/channel';
import { DocumentIcon, documentTitle, useDocumentPlace } from '@/entities/document';
import { nameLookup, useMembers } from '@/entities/member';
import { messageSearch, type Message } from '@/entities/message';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { formatDate, useDocumentTitle } from '@/shared/lib';
import { MessagePreview } from '@/widgets/message-preview';
import { GroupHeading, Loading, LoadError } from '@/shared/ui';
import { PageHeader } from '@/widgets/page-header';
import { pageSearchQuery, searchQuery } from '../api/search.ts';
import { useHighlight } from '../lib/highlight.ts';

const typingDelay = 250;

const focusOnMount = (input: HTMLInputElement | null) => input?.focus();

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
  const [shown, setShown] = useState(query);
  const [requested, setRequested] = useState<string | null>(null);
  if (shown !== query) {
    setShown(query);
    if (query === requested) setRequested(null);
    else setDraft(query);
  }
  const members = useMembers(workspace.id);
  const documentPlace = useDocumentPlace(workspace.id);
  const results = useInfiniteQuery(searchQuery(workspace.id, query));
  const list = useRef<HTMLDivElement>(null);
  const pages = useQuery(pageSearchQuery(workspace.id, query));
  const messages = results.data?.pages.flat() ?? [];
  const matchedPages = pages.data ?? [];
  useHighlight(list, query, results.data, pages.data);

  useEffect(() => {
    const next = draft.trim();
    if (next === query) return;
    const timer = setTimeout(() => {
      setRequested(next);
      void navigate({
        to: '/$workspace/search',
        params: { workspace: workspace.slug },
        search: next ? { q: next } : {},
        replace: true,
      });
    }, typingDelay);
    return () => clearTimeout(timer);
  }, [draft, query, navigate, workspace.slug]);

  const nameOf = nameLookup(members.byId);
  const openChannel = useOpenChannel(workspace.slug);
  const open = (message: Message) => void openChannel(message.channelId, messageSearch(message));

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Search" />
      <div className="px-4 pb-2">
        <InputGroup>
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="Search messages and pages"
            placeholder="Search messages and pages"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            ref={focusOnMount}
          />
        </InputGroup>
      </div>
      <div ref={list} className="flex-1 overflow-y-auto">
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
          <Loading className="p-6" />
        ) : results.isLoadingError || pages.isLoadingError ? (
          <LoadError
            onRetry={() => {
              void results.refetch();
              void pages.refetch();
            }}
          />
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
              <section aria-label="Pages" className="pb-2">
                <GroupHeading>Pages</GroupHeading>
                {matchedPages.map((page) => (
                  <Link
                    key={page.id}
                    to="/$workspace/doc/$documentId"
                    params={{ workspace: workspace.slug, documentId: page.id }}
                    className="grid gap-0.5 px-4 py-2 hover:bg-muted/60"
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
              </section>
            )}
            <section aria-label="Messages">
              {matchedPages.length > 0 && messages.length > 0 && (
                <GroupHeading>Messages</GroupHeading>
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
            </section>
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
