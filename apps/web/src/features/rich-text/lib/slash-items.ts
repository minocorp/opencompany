import type { Editor, Range } from '@tiptap/core';
import {
  CodeIcon,
  Heading1Icon,
  Heading2Icon,
  Heading3Icon,
  ImageIcon,
  ListChecksIcon,
  ListIcon,
  ListOrderedIcon,
  MinusIcon,
  PilcrowIcon,
  QuoteIcon,
  TableIcon,
} from 'lucide-react';
import type { MenuItem } from '../model/menu-store.ts';

const block = (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range);

export function slashItems(pickImage: ((editor: Editor) => void) | undefined): MenuItem[] {
  const item = (
    key: string,
    label: string,
    icon: MenuItem['icon'],
    hint: string,
    run: MenuItem['run'],
  ): MenuItem => ({ key, label, icon, hint, section: 'Blocks', run });
  return [
    item('text', 'Text', PilcrowIcon, '', (editor, range) =>
      block(editor, range).setParagraph().run(),
    ),
    item('h1', 'Heading 1', Heading1Icon, '#', (editor, range) =>
      block(editor, range).setHeading({ level: 1 }).run(),
    ),
    item('h2', 'Heading 2', Heading2Icon, '##', (editor, range) =>
      block(editor, range).setHeading({ level: 2 }).run(),
    ),
    item('h3', 'Heading 3', Heading3Icon, '###', (editor, range) =>
      block(editor, range).setHeading({ level: 3 }).run(),
    ),
    item('bullets', 'Bulleted list', ListIcon, '-', (editor, range) =>
      block(editor, range).toggleBulletList().run(),
    ),
    item('numbers', 'Numbered list', ListOrderedIcon, '1.', (editor, range) =>
      block(editor, range).toggleOrderedList().run(),
    ),
    item('todo', 'To-do list', ListChecksIcon, '[]', (editor, range) =>
      block(editor, range).toggleTaskList().run(),
    ),
    item('quote', 'Quote', QuoteIcon, '>', (editor, range) =>
      block(editor, range).setBlockquote().run(),
    ),
    item('code', 'Code block', CodeIcon, '```', (editor, range) =>
      block(editor, range).setCodeBlock().run(),
    ),
    item('divider', 'Divider', MinusIcon, '---', (editor, range) =>
      block(editor, range).setHorizontalRule().run(),
    ),
    item('table', 'Table', TableIcon, '', (editor, range) =>
      block(editor, range).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
    ),
    ...(pickImage
      ? [
          item('image', 'Image', ImageIcon, '', (editor, range) => {
            block(editor, range).run();
            pickImage(editor);
          }),
        ]
      : []),
  ];
}

export const matches = (label: string, query: string) =>
  label.toLowerCase().includes(query.trim().toLowerCase());
