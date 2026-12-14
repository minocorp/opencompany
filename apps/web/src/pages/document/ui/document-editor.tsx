import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { EditorContent, useEditor } from '@tiptap/react';
import { useState } from 'react';
import { Skeleton } from '@opencompany/ui/components/skeleton';
import { cn } from '@opencompany/ui/lib/utils';
import type { Workspace } from '@/entities/workspace';
import { documentBehaviour } from '../model/behaviour.ts';
import { editorExtensions } from '../model/extensions.ts';
import { pickImages } from '../model/images.ts';
import { mentionSource } from '../model/mention-source.ts';
import { MenuStore } from '../model/menu-store.ts';
import { useSynced, type DocumentSession } from '../model/session.ts';
import { FormatMenu } from './format-menu.tsx';
import { SuggestionMenu } from './suggestion-menu.tsx';

export function DocumentEditor({
  session,
  workspace,
  documentId,
}: {
  session: DocumentSession;
  workspace: Workspace;
  documentId: string;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const synced = useSynced(session.provider);
  const [slashMenu] = useState(() => new MenuStore());
  const [mentionMenu] = useState(() => new MenuStore());
  const target = { workspaceId: workspace.id, documentId };

  const editor = useEditor(
    {
      extensions: [
        ...editorExtensions({
          session,
          slashMenu,
          mentionMenu,
          mentionSource: mentionSource(queryClient, workspace, documentId),
          pickImage: (editor) => pickImages(editor, target),
        }),
        documentBehaviour({
          ...target,
          openLink: (href) => {
            if (href.startsWith('/')) void navigate({ href });
            else window.open(href, '_blank', 'noopener,noreferrer');
          },
        }),
      ],
      editorProps: {
        attributes: {
          'aria-label': 'Page content',
          class: 'document-content min-h-64 pb-[40vh] outline-none',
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
      <EditorContent editor={editor} className={cn(!synced && 'hidden')} />
      {editor && <FormatMenu editor={editor} />}
      <SuggestionMenu store={slashMenu} label="Blocks" />
      <SuggestionMenu store={mentionMenu} label="Link to people, pages and issues" />
    </>
  );
}
