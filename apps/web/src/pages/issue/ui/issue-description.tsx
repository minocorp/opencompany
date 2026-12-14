import { useEffect, useRef } from 'react';
import { fromMarkdown, labelMentions, toMarkdown } from '@opencompany/editor';
import { useUpdateIssue, type Issue } from '@/entities/issue';
import { useMembers } from '@/entities/member';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { RichTextContent, useIssueKeys, useRichEditor } from '@/features/rich-text';

const saveDelay = 800;

export function IssueDescription({
  issue,
  workspace,
  viewer,
}: {
  issue: Issue;
  workspace: Workspace;
  viewer: Viewer;
}) {
  const update = useUpdateIssue();
  const members = useMembers(workspace.id);
  const issueKeys = useIssueKeys(workspace.id);
  const saved = useRef(issue.description);
  const timer = useRef<number | undefined>(undefined);
  const parse = (markdown: string) =>
    labelMentions(fromMarkdown(markdown, { issueKeys }), (id) => members.byId.get(id)?.name);

  const { editor, menus } = useRichEditor(
    {
      workspace,
      placeholder: 'Add a description…',
      blocks: true,
      content: issue.description ? parse(issue.description) : '',
      editorProps: {
        attributes: { 'aria-label': 'Description', class: 'rich-text min-h-10 text-[0.9375rem]' },
      },
      onUpdate: () => {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(save, saveDelay);
      },
      onBlur: () => save(),
    },
    [issue.id],
  );

  function save() {
    window.clearTimeout(timer.current);
    if (!editor) return;
    const description = editor.isEmpty ? '' : toMarkdown(editor.getJSON());
    if (description === saved.current) return;
    saved.current = description;
    update(issue, { description });
  }

  useEffect(() => {
    if (!editor || editor.isFocused || issue.description === saved.current) return;
    saved.current = issue.description;
    editor.commands.setContent(issue.description ? parse(issue.description) : '', {
      emitUpdate: false,
    });
  });

  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (!editor) return null;
  return (
    <RichTextContent editor={editor} menus={menus} scope={{ workspace, viewerId: viewer.id }} />
  );
}
