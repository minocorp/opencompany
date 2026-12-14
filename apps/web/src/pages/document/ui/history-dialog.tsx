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
  DialogHeader,
  DialogTitle,
} from '@opencompany/ui/components/dialog';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@opencompany/ui/components/empty';
import { Spinner } from '@opencompany/ui/components/spinner';
import { cn } from '@opencompany/ui/lib/utils';
import type { DocumentSummary } from '@/entities/document';
import { useMembers } from '@/entities/member';
import { useIssueKeys } from '@/features/rich-text';
import { errorMessage, orpc } from '@/shared/api';
import { formatDate, formatTime } from '@/shared/lib';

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
  const members = useMembers(document.workspaceId);
  const issueKeys = useIssueKeys(document.workspaceId);
  const versions = useQuery({
    ...orpc.documents.versions.queryOptions({ input: { documentId: document.id } }),
    enabled: open,
  });
  const [chosenId, setChosenId] = useState<string | null>(null);
  const list = versions.data ?? [];
  const selected = list.find(({ id }) => id === chosenId) ?? list[0];
  const restore = useMutation(
    orpc.documents.restore.mutationOptions({
      onSuccess: () => {
        toast.success('Version restored');
        onOpenChange(false);
      },
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );
  const nameOf = (userId: string) => members.byId.get(userId)?.name ?? 'Someone';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[80vh] flex-col gap-0 p-0 sm:max-w-5xl">
        <DialogHeader className="border-b p-4">
          <DialogTitle>Page history</DialogTitle>
          <DialogDescription>
            Edits are saved as one version every ten minutes. Restoring keeps the current content as
            its own version.
          </DialogDescription>
        </DialogHeader>
        {versions.isPending ? (
          <div className="flex flex-1 items-center justify-center">
            <Spinner />
          </div>
        ) : list.length === 0 || !selected ? (
          <Empty className="flex-1">
            <EmptyHeader>
              <EmptyTitle>No versions yet</EmptyTitle>
              <EmptyDescription>Versions appear once the page has been edited.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="flex min-h-0 flex-1">
            <ul aria-label="Versions" className="w-64 shrink-0 overflow-y-auto border-r p-2">
              {list.map((version, index) => (
                <li key={version.id}>
                  <button
                    type="button"
                    aria-current={version.id === selected.id}
                    className={cn(
                      'grid w-full gap-0.5 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted/60',
                      version.id === selected.id && 'bg-muted',
                    )}
                    onClick={() => setChosenId(version.id)}
                  >
                    <span className="font-medium">
                      {index === 0 ? 'Current version' : when(version.createdAt)}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      {index === 0 && `${when(version.createdAt)} · `}
                      {version.editorIds.map(nameOf).join(', ') || 'Created'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex-1 overflow-y-auto px-8 py-6">
                <VersionPreview
                  key={selected.id}
                  documentId={document.id}
                  versionId={selected.id}
                  nameOf={(userId) => members.byId.get(userId)?.name}
                  issueKeys={issueKeys}
                />
              </div>
              <div className="flex justify-end border-t p-3">
                <Button
                  disabled={selected.id === list[0]?.id || restore.isPending}
                  onClick={() =>
                    restore.mutate({ documentId: document.id, versionId: selected.id })
                  }
                >
                  <HistoryIcon /> Restore this version
                </Button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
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
  if (version.isPending)
    return (
      <div className="flex justify-center p-6">
        <Spinner />
      </div>
    );
  return <EditorContent editor={editor} />;
}
