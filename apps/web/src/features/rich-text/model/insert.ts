import type { Editor, JSONContent, Range } from '@tiptap/core';

const insert = (editor: Editor, range: Range, node: JSONContent) =>
  editor
    .chain()
    .focus()
    .insertContentAt(range, [node, { type: 'text', text: ' ' }])
    .run();

export const insertMention = (editor: Editor, range: Range, id: string, label: string) =>
  insert(editor, range, { type: 'mention', attrs: { id, label } });

export const insertIssue = (editor: Editor, range: Range, identifier: string) =>
  insert(editor, range, { type: 'issueReference', attrs: { identifier } });

export const insertLink = (editor: Editor, range: Range, text: string, href: string) =>
  insert(editor, range, { type: 'text', text, marks: [{ type: 'link', attrs: { href } }] });
