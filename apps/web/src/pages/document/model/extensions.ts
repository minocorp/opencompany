import {
  Extension,
  mergeAttributes,
  type AnyExtension,
  type Editor,
  type Range,
} from '@tiptap/core';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCaret from '@tiptap/extension-collaboration-caret';
import { Placeholder } from '@tiptap/extensions';
import { PluginKey } from '@tiptap/pm/state';
import Suggestion from '@tiptap/suggestion';
import { contentField, documentExtensions } from '@opencompany/editor';
import { matches, slashItems } from '../lib/slash-items.ts';
import type { MenuItem, MenuStore } from './menu-store.ts';
import type { DocumentSession } from './session.ts';
import { renderInto, runItem } from './suggestion-render.ts';

export type MentionSource = (query: string) => Promise<MenuItem[]>;

function menuTrigger(
  name: string,
  char: string,
  store: MenuStore,
  items: (query: string) => MenuItem[] | Promise<MenuItem[]>,
) {
  const pluginKey = new PluginKey(name);
  return Extension.create({
    name,
    addProseMirrorPlugins() {
      return [
        Suggestion<MenuItem>({
          editor: this.editor,
          char,
          pluginKey,
          items: ({ query }) => items(query),
          allow: ({ editor }) => !editor.isActive('codeBlock'),
          command: runItem,
          render: renderInto(store),
        }),
      ];
    },
  });
}

export function insertLink(editor: Editor, range: Range, text: string, href: string) {
  editor
    .chain()
    .focus()
    .insertContentAt(range, [
      { type: 'text', text, marks: [{ type: 'link', attrs: { href } }] },
      { type: 'text', text: ' ' },
    ])
    .run();
}

export function insertMention(editor: Editor, range: Range, id: string, label: string) {
  editor
    .chain()
    .focus()
    .insertContentAt(range, [
      { type: 'mention', attrs: { id, label } },
      { type: 'text', text: ' ' },
    ])
    .run();
}

export function editorExtensions({
  session,
  slashMenu,
  mentionMenu,
  mentionSource,
  pickImage,
}: {
  session: DocumentSession;
  slashMenu: MenuStore;
  mentionMenu: MenuStore;
  mentionSource: MentionSource;
  pickImage: (editor: Editor) => void;
}): AnyExtension[] {
  const blocks = slashItems(pickImage);
  return [
    ...documentExtensions({
      mention: {
        HTMLAttributes: { class: 'rounded bg-primary/10 px-0.5 font-medium text-primary' },
        renderHTML: ({ node, options }) => [
          'span',
          mergeAttributes(options.HTMLAttributes, { 'data-mention': node.attrs['id'] }),
          `@${String(node.attrs['label'] ?? 'someone')}`,
        ],
        suggestion: { allow: () => false },
      },
    }),
    Placeholder.configure({
      placeholder: ({ node }) =>
        node.type.name === 'heading' ? 'Heading' : "Write, or press '/' for blocks and '@' to link",
    }),
    menuTrigger('blockMenu', '/', slashMenu, (query) =>
      blocks.filter((item) => matches(item.label, query)),
    ),
    menuTrigger('linkMenu', '@', mentionMenu, mentionSource),
    Collaboration.configure({ document: session.document, field: contentField }),
    CollaborationCaret.configure({ provider: session.provider, user: session.user }),
  ];
}
