import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { CloudOffIcon, EllipsisIcon, HistoryIcon, MessageSquareIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@opencompany/ui/components/dropdown-menu';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@opencompany/ui/components/empty';
import { Spinner } from '@opencompany/ui/components/spinner';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { cn } from '@opencompany/ui/lib/utils';
import { channelQuery } from '@/entities/channel';
import {
  ancestorsOf,
  DocumentIcon,
  documentsQuery,
  documentTitle,
  type DocumentSummary,
} from '@/entities/document';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { useDocumentActions } from '@/features/manage-document';
import { contentColumn, DropdownMenuActions, SidePanel } from '@/shared/ui';
import { Conversation } from '@/widgets/conversation';
import { PageHeader } from '@/widgets/page-header';
import {
  useConnected,
  useDocumentSession,
  usePeers,
  type DocumentSession,
} from '../model/session.ts';
import { DocumentEditor } from './document-editor.tsx';
import { DocumentIconPicker } from './document-icon-picker.tsx';
import { DocumentTitle } from './document-title.tsx';
import { HistoryDialog } from './history-dialog.tsx';
import { Presence } from './presence.tsx';
import { useDocumentTitle } from '@/shared/lib';
import { FavoriteButton } from '@/features/favorite';

export function DocumentPage({
  workspace,
  viewer,
  documentId,
  commentsOpen,
  onCommentsChange,
}: {
  workspace: Workspace;
  viewer: Viewer;
  documentId: string;
  commentsOpen: boolean;
  onCommentsChange: (open: boolean) => void;
}) {
  const documents = useQuery(documentsQuery(workspace.id));
  const document = documents.data?.find(({ id }) => id === documentId);
  useDocumentTitle(document && documentTitle(document), workspace.name);
  const session = useDocumentSession(documentId, viewer);

  if (documents.isSuccess && !document)
    return (
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyTitle>Page not found</EmptyTitle>
          <EmptyDescription>It may have been deleted.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  if (!document || !session)
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner />
      </div>
    );

  return (
    <div className="flex h-full min-h-0">
      <section className="flex min-w-0 flex-1 flex-col">
        <DocumentHeader
          document={document}
          documents={documents.data ?? []}
          session={session}
          workspace={workspace}
          viewer={viewer}
          commentsOpen={commentsOpen}
          onCommentsChange={onCommentsChange}
        />
        <div className="flex-1 overflow-y-auto">
          <article className={cn(contentColumn, 'grid gap-3 pt-8')}>
            <div className="group/heading grid gap-2">
              <DocumentIconPicker document={document} />
              <DocumentTitle
                key={document.id}
                document={document}
                onEnter={() =>
                  globalThis.document
                    .querySelector<HTMLElement>('[aria-label="Page content"]')
                    ?.focus()
                }
              />
            </div>
            <DocumentEditor
              session={session}
              workspace={workspace}
              viewer={viewer}
              documentId={document.id}
            />
          </article>
        </div>
      </section>
      {commentsOpen && (
        <CommentsPanel
          document={document}
          workspace={workspace}
          viewer={viewer}
          onClose={() => onCommentsChange(false)}
        />
      )}
    </div>
  );
}

function DocumentHeader({
  document,
  documents,
  session,
  workspace,
  viewer,
  commentsOpen,
  onCommentsChange,
}: {
  document: DocumentSummary;
  documents: DocumentSummary[];
  session: DocumentSession;
  workspace: Workspace;
  viewer: Viewer;
  commentsOpen: boolean;
  onCommentsChange: (open: boolean) => void;
}) {
  const peers = usePeers(session);
  const connected = useConnected(session.provider);
  const [historyOpen, setHistoryOpen] = useState(false);
  const { actions, dialogs } = useDocumentActions(document, workspace, viewer, {
    activeId: document.id,
  });
  const ancestors = ancestorsOf(documents, document.id);

  return (
    <PageHeader
      parents={ancestors.map((ancestor) => (
        <Link
          key={ancestor.id}
          to="/$workspace/doc/$documentId"
          params={{ workspace: workspace.slug, documentId: ancestor.id }}
        >
          {documentTitle(ancestor)}
        </Link>
      ))}
      icon={<DocumentIcon document={document} />}
      title={documentTitle(document)}
    >
      {!connected && (
        <Tooltip>
          <TooltipTrigger
            render={<span className="flex items-center gap-1 text-xs text-muted-foreground" />}
          >
            <CloudOffIcon className="size-3.5" /> Offline
          </TooltipTrigger>
          <TooltipContent>Your edits are kept and sync when you reconnect.</TooltipContent>
        </Tooltip>
      )}
      <Presence peers={peers} />
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label="History"
        title="History"
        onClick={() => setHistoryOpen(true)}
      >
        <HistoryIcon />
      </Button>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label="Comments"
        aria-pressed={commentsOpen}
        title="Comments"
        className={cn(commentsOpen && 'bg-accent text-accent-foreground')}
        onClick={() => onCommentsChange(!commentsOpen)}
      >
        <MessageSquareIcon />
      </Button>
      <FavoriteButton workspaceId={workspace.id} target={{ documentId: document.id }} />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button size="icon-sm" variant="ghost" aria-label="Page options" />}
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuActions actions={actions} />
        </DropdownMenuContent>
      </DropdownMenu>
      {dialogs}
      <HistoryDialog document={document} open={historyOpen} onOpenChange={setHistoryOpen} />
    </PageHeader>
  );
}

function CommentsPanel({
  document,
  workspace,
  viewer,
  onClose,
}: {
  document: DocumentSummary;
  workspace: Workspace;
  viewer: Viewer;
  onClose: () => void;
}) {
  const channel = useQuery(channelQuery(document.channelId));
  return (
    <SidePanel label="Comments" title="Comments" onClose={onClose}>
      {channel.data ? (
        <Conversation
          key={channel.data.id}
          workspace={workspace}
          viewer={viewer}
          channel={channel.data}
          header={null}
          intro={
            <p className="px-4 pt-4 pb-2 text-sm text-muted-foreground">
              Discuss this page. Everyone in the workspace can read and reply.
            </p>
          }
          placeholder="Add a comment…"
          canPost={!channel.data.archivedAt}
        />
      ) : (
        <div className="flex flex-1 items-center justify-center">
          <Spinner />
        </div>
      )}
    </SidePanel>
  );
}
