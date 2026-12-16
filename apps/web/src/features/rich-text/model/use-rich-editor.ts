import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import type { AnyExtension } from '@tiptap/core';
import { useEditor, type UseEditorOptions } from '@tiptap/react';
import { useEffect, useState, type DependencyList } from 'react';
import { teamsQuery } from '@/entities/issue';
import { richTextExtensions, setPlaceholder, type RichTextMenus } from './extensions.ts';
import type { ImageTarget } from './images.ts';
import { linkSource } from './link-source.ts';
import { MenuStore } from './menu-store.ts';

export function useIssueKeys(workspaceId: string) {
  const { data: teams = [] } = useQuery(teamsQuery(workspaceId));
  return teams.map(({ key }) => key);
}

export function useRichEditor(
  {
    workspace,
    placeholder,
    blocks = false,
    images,
    currentDocumentId,
    collaborative = false,
    extensions = [],
    ...options
  }: Omit<UseEditorOptions, 'extensions'> & {
    workspace: { id: string; slug: string };
    placeholder: string;
    blocks?: boolean;
    images?: ImageTarget | undefined;
    currentDocumentId?: string;
    collaborative?: boolean;
    extensions?: AnyExtension[];
  },
  dependencies: DependencyList = [],
) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [menus] = useState<RichTextMenus>(() => ({
    blocks: new MenuStore(),
    links: new MenuStore(),
  }));
  const editor = useEditor(
    {
      ...options,
      extensions: [
        ...richTextExtensions({
          menus,
          links: linkSource(queryClient, workspace, currentDocumentId),
          blocks,
          issueKeys: () =>
            (queryClient.getQueryData(teamsQuery(workspace.id).queryKey) ?? []).map(
              ({ key }) => key,
            ),
          placeholder,
          images,
          collaborative,
          openLink: (href) => {
            if (href.startsWith('/')) void navigate({ href });
            else window.open(href, '_blank', 'noopener,noreferrer');
          },
        }),
        ...extensions,
      ],
    },
    dependencies,
  );
  useEffect(() => {
    if (editor && !editor.isDestroyed) setPlaceholder(editor, placeholder);
  }, [editor, placeholder]);
  return { editor, menus };
}
