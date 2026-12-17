import { useMutation, useQuery } from '@tanstack/react-query';
import { EditorContent, useEditor } from '@tiptap/react';
import { HistoryIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { documentExtensions, fromMarkdown, labelMentions } from '@opencompany/editor';
import { Button } from '@opencompany/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@opencompany/ui/components/dialog';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@opencompany/ui/components/empty';
import { cn } from '@opencompany/ui/lib/utils';
import type { DocumentSummary } from '@/entities/document';
import { nameLookup, useMembers } from '@/entities/member';
import { useIssueKeys } from '@/features/rich-text';
import { orpc, toastError, type Outputs } from '@/shared/api';
import { formatDate, formatTime } from '@/shared/lib';
import { Loading, LoadError } from '@/shared/ui';

type Version = Outputs['documents']['versions'][number];

const mentionClass = 'rounded-md bg-muted px-1.5 font-medium';

const when = (value: Date) => `${formatDate(value)}, ${formatTime(value)}`;

export function HistoryDialog({
  document,
  open,
  onOpenChange,
}: {
  document: DocumentSummary;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const versions = useQuery({
    ...orpc.documents.versions.queryOptions({ input: { documentId: document.id } }),
    enabled: open,
    staleTime: 0,
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[80dvh] flex-col gap-0 p-0 sm:max-w-5xl">
        <DialogHeader className="p-4">
          <DialogTitle>Page history</DialogTitle>
          <DialogDescription>
            Edits are saved as one version every ten minutes. Restoring keeps the current content as
            its own version.
          </DialogDescription>
        </DialogHeader>
        {versions.isPending && <Loading className="flex-1" />}
        {versions.isLoadingError && (
          <LoadError className="flex-1" onRetry={() => void versions.refetch()} />
        )}
        {versions.data &&
          (versions.data.length === 0 ? (
            <Empty className="flex-1">
              <EmptyHeader>
                <EmptyTitle>No versions yet</EmptyTitle>
                <EmptyDescription>Versions appear once the page has been edited.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <VersionBrowser
              document={document}
              versions={versions.data}
              onRestored={() => onOpenChange(false)}
            />
          ))}
      </DialogContent>
    </Dialog>
  );
}

/** The versions beside, or above on a narrow screen, the one being previewed. */
function VersionBrowser({
  document,
  versions,
  onRestored,
}: {
  document: DocumentSummary;
  versions: Version[];
  onRestored: () => void;
}) {
  const members = useMembers(document.workspaceId);
  const issueKeys = useIssueKeys(document.workspaceId);
  const nameOf = nameLookup(members.byId);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const current = versions[0]!;
  const selected = versions.find(({ id }) => id === chosenId) ?? current;
  const restore = useMutation(
    orpc.documents.restore.mutationOptions({
      onSuccess: () => {
        toast.success('Version restored');
        onRestored();
      },
      onError: toastError,
    }),
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
      <ul
        aria-label="Versions"
        className="max-h-40 shrink-0 overflow-y-auto p-2 sm:max-h-none sm:w-64"
      >
        {versions.map((version) => (
          <li key={version.id}>
            <button
              type="button"
              aria-current={version.id === selected.id}
              className={cn(
                'grid w-full gap-0.5 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted',
                version.id === selected.id && 'bg-accent',
              )}
              onClick={() => setChosenId(version.id)}
            >
              <span className="font-medium">
                {version === current ? 'Current version' : when(version.createdAt)}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {version === current && `${when(version.createdAt)} · `}
                {version.editorIds.map(nameOf).join(', ') || 'Created'}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
          <VersionPreview
            key={selected.id}
            documentId={document.id}
            versionId={selected.id}
            nameOf={(userId) => members.byId.get(userId)?.name}
            issueKeys={issueKeys}
          />
        </div>
        <DialogFooter className="p-3">
          <Button
            disabled={selected === current}
            loading={restore.isPending}
            onClick={() => restore.mutate({ documentId: document.id, versionId: selected.id })}
          >
            <HistoryIcon /> Restore this version
          </Button>
        </DialogFooter>
      </div>
    </div>
  );
}

function VersionPreview({
  documentId,
  versionId,
  nameOf,
  issueKeys,
}: {
  documentId: string;
  versionId: string;
  nameOf: (userId: string) => string | undefined;
  issueKeys: string[];
}) {
  const version = useQuery(
    orpc.documents.version.queryOptions({ input: { documentId, versionId } }),
  );
  const editor = useEditor(
    {
      editable: false,
      extensions: documentExtensions({ mention: { HTMLAttributes: { class: mentionClass } } }),
      content: version.data
        ? labelMentions(fromMarkdown(version.data.markdown, { issueKeys }), nameOf)
        : null,
      editorProps: {
        attributes: { class: 'rich-text document-content', 'aria-label': 'Version content' },
      },
    },
    [version.data],
  );
  if (version.isPending) return <Loading className="p-6" />;
  if (version.isLoadingError) return <LoadError onRetry={() => void version.refetch()} />;
  return <EditorContent editor={editor} />;
}
