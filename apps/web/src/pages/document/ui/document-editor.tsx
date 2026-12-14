import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCaret from '@tiptap/extension-collaboration-caret';
import { contentField } from '@opencompany/editor';
import { Skeleton } from '@opencompany/ui/components/skeleton';
import { cn } from '@opencompany/ui/lib/utils';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { RichTextContent, useRichEditor } from '@/features/rich-text';
import { useSynced, type DocumentSession } from '../model/session.ts';

export function DocumentEditor({
  session,
  workspace,
  viewer,
  documentId,
}: {
  session: DocumentSession;
  workspace: Workspace;
  viewer: Viewer;
  documentId: string;
}) {
  const synced = useSynced(session.provider);
  const { editor, menus } = useRichEditor(
    {
      workspace,
      placeholder: "Write, or press '/' for blocks and '@' to link",
      blocks: true,
      images: { workspaceId: workspace.id, documentId },
      currentDocumentId: documentId,
      collaborative: true,
      extensions: [
        Collaboration.configure({ document: session.document, field: contentField }),
        CollaborationCaret.configure({ provider: session.provider, user: session.user }),
      ],
      editorProps: {
        attributes: {
          'aria-label': 'Page content',
          class: 'rich-text document-content min-h-64 pb-[40vh] outline-none',
        },
      },
    },
    [session],
  );

  return (
    <>
      {!synced && (
        <div className="grid gap-3 pt-1" aria-busy aria-label="Loading page">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      )}
      {editor && (
        <RichTextContent
          editor={editor}
          menus={menus}
          scope={{ workspace, viewerId: viewer.id }}
          className={cn(!synced && 'hidden')}
        />
      )}
    </>
  );
}
