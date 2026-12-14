import { EditorContent, type Editor } from '@tiptap/react';
import type { RichTextMenus } from '../model/extensions.ts';
import { RichTextScopeContext, type RichTextScope } from '../model/scope.ts';
import { FormatMenu } from './format-menu.tsx';
import { SuggestedEditMenu } from './suggested-edit-menu.tsx';
import { SuggestionMenu } from './suggestion-menu.tsx';

export function RichTextContent({
  editor,
  menus,
  scope,
  className,
}: {
  editor: Editor;
  menus: RichTextMenus;
  scope: RichTextScope;
  className?: string;
}) {
  return (
    <RichTextScopeContext value={scope}>
      <EditorContent editor={editor} className={className} />
      <FormatMenu editor={editor} />
      <SuggestedEditMenu editor={editor} />
      <SuggestionMenu store={menus.blocks} label="Blocks" />
      <SuggestionMenu store={menus.links} label="Link to people, pages and issues" />
    </RichTextScopeContext>
  );
}
