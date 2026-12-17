import {
  useInfiniteQuery,
  useQuery,
  type InfiniteData,
  type UseInfiniteQueryResult,
  type UseQueryResult,
} from '@tanstack/react-query';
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
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '@opencompany/ui/components/item';
import { cn } from '@opencompany/ui/lib/utils';
import { ChannelPlace, useOpenChannel } from '@/entities/channel';
import { DocumentIcon, documentTitle, useDocumentPlace } from '@/entities/document';
import { nameLookup, useMembers } from '@/entities/member';
import { messageSearch, type Message } from '@/entities/message';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import type { Outputs } from '@/shared/api';
import { formatDate, useDocumentTitle } from '@/shared/lib';
import { GroupHeading, Loading, LoadError } from '@/shared/ui';
import { MessagePreview } from '@/widgets/message-preview';
import { PageHeader } from '@/widgets/page-header';
import { pageSearchQuery, searchQuery } from '../api/search.ts';
import { useHighlight } from '../lib/highlight.ts';

type PageMatch = Outputs['documents']['search'][number];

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
  const results = useInfiniteQuery(searchQuery(workspace.id, query));
  const list = useRef<HTMLDivElement>(null);
  const pages = useQuery(pageSearchQuery(workspace.id, query));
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
      <div
        ref={list}
        className={cn(
          'flex flex-1 flex-col overflow-y-auto',
          (results.isPlaceholderData || pages.isPlaceholderData) && 'opacity-60 transition-opacity',
        )}
      >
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
        ) : (
          <SearchResults
            workspace={workspace}
            viewer={viewer}
            query={query}
            results={results}
            pages={pages}
          />
        )}
      </div>
    </div>
  );
}

type SearchResultsProps = {
  workspace: Workspace;
  viewer: Viewer;
  query: string;
  results: UseInfiniteQueryResult<InfiniteData<Message[]>>;
  pages: UseQueryResult<PageMatch[]>;
};

/** Pages, then messages, or whatever stands in for them: a spinner, a retry, or "no results". */
function SearchResults({ workspace, viewer, query, results, pages }: SearchResultsProps) {
  const members = useMembers(workspace.id);
  const documentPlace = useDocumentPlace(workspace.id);
  const openChannel = useOpenChannel(workspace.slug);
  const nameOf = nameLookup(members.byId);
  const messages = results.data?.pages.flat() ?? [];
  const matchedPages = pages.data ?? [];
  const failed = results.isLoadingError || pages.isLoadingError;
  const retry = () => {
    if (results.isLoadingError) void results.refetch();
    if (pages.isLoadingError) void pages.refetch();
  };

  if (messages.length === 0 && matchedPages.length === 0) {
    if (results.isPending || pages.isPending) return <Loading className="p-6" />;
    if (failed) return <LoadError onRetry={retry} />;
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No results</EmptyTitle>
          <EmptyDescription className="wrap-anywhere">Nothing matches “{query}”.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <>
      {matchedPages.length > 0 && (
        <section aria-label="Pages" className="pb-2">
          <GroupHeading>Pages</GroupHeading>
          {matchedPages.map((page) => (
            <Item
              key={page.id}
              render={
                <Link
                  to="/$workspace/doc/$documentId"
                  params={{ workspace: workspace.slug, documentId: page.id }}
                />
              }
              className="rounded-none"
            >
              <ItemMedia>
                <DocumentIcon document={page} />
              </ItemMedia>
              <ItemContent>
                <ItemTitle>{documentTitle(page)}</ItemTitle>
                {page.snippet && <ItemDescription>{page.snippet}</ItemDescription>}
              </ItemContent>
            </Item>
          ))}
        </section>
      )}
      <section aria-label="Messages">
        {matchedPages.length > 0 && messages.length > 0 && <GroupHeading>Messages</GroupHeading>}
        {messages.map((message) => (
          <MessagePreview
            key={message.id}
            message={message}
            members={members.byId}
            onOpen={() => void openChannel(message.channelId, messageSearch(message))}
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
        ))}
      </section>
      {results.hasNextPage && (
        <div className="flex justify-center p-3">
          <Button
            variant="outline"
            size="sm"
            loading={results.isFetchingNextPage}
            onClick={() => void results.fetchNextPage()}
          >
            Show more
          </Button>
        </div>
      )}
      {failed && <LoadError className="p-4" onRetry={retry} />}
    </>
  );
}
