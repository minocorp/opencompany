import { useEffect, useRef, useState } from 'react';
import { fromMarkdown, labelMentions, toMarkdown } from '@opencompany/editor';
import { useMembers } from '@/entities/member';
import { pendingSave } from '../lib/pending-save.ts';
import { useIssueKeys, useRichEditor } from '../model/use-rich-editor.ts';
import { RichTextContent } from './rich-text-content.tsx';

const saveDelay = 800;

export function AutosaveRichText({
  documentKey,
  value,
  onSave,
  workspace,
  viewerId,
  label,
  placeholder,
}: {
  documentKey: string;
  value: string;
  onSave: (markdown: string) => void;
  workspace: { id: string; slug: string };
  viewerId: string;
  label: string;
  placeholder: string;
}) {
  const members = useMembers(workspace.id);
  const issueKeys = useIssueKeys(workspace.id);
  const saved = useRef(value);
  const [autosave] = useState(() => pendingSave(saveDelay));
  const parse = (markdown: string) =>
    labelMentions(fromMarkdown(markdown, { issueKeys }), (id) => members.byId.get(id)?.name);

  const { editor, menus } = useRichEditor(
    {
      workspace,
      placeholder,
      blocks: true,
      content: value ? parse(value) : '',
      editorProps: {
        attributes: { 'aria-label': label, class: 'rich-text min-h-10 text-md' },
      },
      onUpdate: () => autosave.schedule(save),
      onBlur: () => save(),
    },
    [documentKey],
  );

  function save() {
    autosave.cancel();
    if (!editor) return;
    const markdown = editor.isEmpty ? '' : toMarkdown(editor.getJSON());
    if (markdown === saved.current) return;
    saved.current = markdown;
    onSave(markdown);
  }

  useEffect(() => {
    if (!editor || editor.isFocused || value === saved.current) return;
    saved.current = value;
    editor.commands.setContent(value ? parse(value) : '', { emitUpdate: false });
  });

  useEffect(() => () => autosave.flush(), [autosave]);

  if (!editor) return null;
  return <RichTextContent editor={editor} menus={menus} scope={{ workspace, viewerId }} />;
}
