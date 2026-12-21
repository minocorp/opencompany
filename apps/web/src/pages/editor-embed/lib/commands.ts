import type { Editor, Range } from '@tiptap/core';
import type { EditorState, Format, HostMessage, Person } from './protocol.ts';

const marks = ['bold', 'italic', 'strike', 'code'] as const;

const headings = [1, 2, 3] as const;

export function applyFormat(editor: Editor, format: Format) {
  const chain = editor.chain();
  switch (format) {
    case 'bold':
      return chain.toggleBold().run();
    case 'italic':
      return chain.toggleItalic().run();
    case 'strike':
      return chain.toggleStrike().run();
    case 'code':
      return chain.toggleCode().run();
    case 'heading1':
      return chain.toggleHeading({ level: 1 }).run();
    case 'heading2':
      return chain.toggleHeading({ level: 2 }).run();
    case 'heading3':
      return chain.toggleHeading({ level: 3 }).run();
    case 'paragraph':
      return chain.setParagraph().run();
    case 'bulletList':
      return chain.toggleBulletList().run();
    case 'orderedList':
      return chain.toggleOrderedList().run();
    case 'taskList':
      return chain.toggleTaskList().run();
    case 'blockquote':
      return chain.toggleBlockquote().run();
    case 'codeBlock':
      return chain.toggleCodeBlock().run();
  }
}

export function blockOf(editor: Editor): Format {
  if (editor.isActive('codeBlock')) return 'codeBlock';
  const level = headings.find((candidate) => editor.isActive('heading', { level: candidate }));
  if (level) return `heading${level}`;
  if (editor.isActive('taskList')) return 'taskList';
  if (editor.isActive('bulletList')) return 'bulletList';
  if (editor.isActive('orderedList')) return 'orderedList';
  if (editor.isActive('blockquote')) return 'blockquote';
  return 'paragraph';
}

export const stateOf = (editor: Editor): EditorState => ({
  marks: marks.filter((mark) => editor.isActive(mark)),
  block: blockOf(editor),
  canUndo: editor.can().undo(),
  canRedo: editor.can().redo(),
});

export const sameState = (first: EditorState | null, second: EditorState) =>
  first !== null &&
  first.block === second.block &&
  first.canUndo === second.canUndo &&
  first.canRedo === second.canRedo &&
  first.marks.join() === second.marks.join();

const inline = (editor: Editor, range: Range | null, node: { type: string; attrs: object }) => {
  const content = [node, { type: 'text', text: ' ' }];
  const chain = editor.chain();
  return (range ? chain.insertContentAt(range, content) : chain.insertContent(content)).run();
};

export const insertMention = (editor: Editor, range: Range | null, person: Person) =>
  inline(editor, range, { type: 'mention', attrs: { id: person.id, label: person.name } });

export function runCommand(editor: Editor, command: HostMessage) {
  switch (command.type) {
    case 'format':
      return applyFormat(editor, command.command);
    case 'insertMention':
      return insertMention(editor, null, command.user);
    case 'insertIssue':
      return inline(editor, null, {
        type: 'issueReference',
        attrs: { identifier: command.issue.identifier },
      });
    case 'insertImage':
      return editor
        .chain()
        .insertContent({
          type: 'image',
          attrs: {
            src: `/files/${command.file.id}/${encodeURIComponent(command.file.name)}`,
            alt: command.file.name,
          },
        })
        .run();
    case 'undo':
      return editor.commands.undo();
    case 'redo':
      return editor.commands.redo();
    case 'focus':
      return editor.commands.focus();
    case 'blur':
      return editor.commands.blur();
    default:
      return false;
  }
}
