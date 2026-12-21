import { Extension, type AnyExtension, type NodeViewRenderer } from '@tiptap/core';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCaret from '@tiptap/extension-collaboration-caret';
import { Placeholder } from '@tiptap/extensions';
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import Suggestion from '@tiptap/suggestion';
import { contentField, documentExtensions } from '@opencompany/editor';
import { insertMention } from '../lib/commands.ts';
import type { MentionQuery } from '../lib/mentions.ts';
import type { Person } from '../lib/protocol.ts';
import { embeddedSource } from '../lib/sources.ts';
import type { EmbedSession } from './session.ts';

function plainView<Element extends HTMLElement>(
  create: () => Element,
  render: (element: Element, node: Node) => void,
): NodeViewRenderer {
  return ({ node }) => {
    const element = create();
    render(element, node);
    return {
      dom: element,
      update: (next) => {
        if (next.type !== node.type) return false;
        render(element, next);
        return true;
      },
    };
  };
}

const imageView = plainView(
  () => document.createElement('img'),
  (image, node) => {
    image.src = embeddedSource(node.attrs['src']);
    image.alt = String(node.attrs['alt'] ?? '');
    image.title = String(node.attrs['title'] ?? '');
  },
);

const mentionView = (nameOf: (id: string) => string | undefined) =>
  plainView(
    () => document.createElement('span'),
    (chip, node) => {
      const id = String(node.attrs['id'] ?? '');
      const label = node.attrs['label'];
      chip.dataset['mention'] = id;
      chip.textContent = `@${typeof label === 'string' && label ? label : (nameOf(id) ?? 'someone')}`;
    },
  );

function mentionTrigger(onQuery: (query: MentionQuery | null) => void) {
  return Extension.create({
    name: 'mentionTrigger',
    addProseMirrorPlugins() {
      return [
        Suggestion<Person, Person>({
          editor: this.editor,
          char: '@',
          pluginKey: new PluginKey('mentionTrigger'),
          allow: ({ editor }) => !editor.isActive('codeBlock'),
          command: ({ editor, range, props }) => insertMention(editor, range, props),
          render: () => ({
            onStart: ({ query, command }) => onQuery({ query, insert: command }),
            onUpdate: ({ query, command }) => onQuery({ query, insert: command }),
            onExit: () => onQuery(null),
          }),
        }),
      ];
    },
  });
}

function embedBehaviour(openLink: (url: string) => void) {
  return Extension.create({
    name: 'embedBehaviour',
    addProseMirrorPlugins() {
      const editor = this.editor;
      return [
        new Plugin({
          key: new PluginKey('embedBehaviour'),
          props: {
            handlePaste: (_view, event) => (event.clipboardData?.files.length ?? 0) > 0,
            handleDrop: (_view, event) => (event.dataTransfer?.files.length ?? 0) > 0,
            handleClick: (_view, _position, event) => {
              const href = (event.target as HTMLElement | null)
                ?.closest('a[href]')
                ?.getAttribute('href');
              if (!href || !editor.view.state.selection.empty) return false;
              openLink(new URL(href, location.href).href);
              return true;
            },
          },
        }),
      ];
    },
  });
}

export function embedExtensions({
  session,
  placeholder,
  nameOf,
  onMention,
  openLink,
}: {
  session: EmbedSession;
  placeholder: string;
  nameOf: (id: string) => string | undefined;
  onMention: (query: MentionQuery | null) => void;
  openLink: (url: string) => void;
}): AnyExtension[] {
  return [
    ...documentExtensions({
      collaborative: true,
      mention: { suggestion: { allow: () => false } },
      nodeViews: { mention: mentionView(nameOf), image: imageView },
    }),
    Placeholder.configure({
      placeholder: ({ node }) => (node.type.name === 'paragraph' ? placeholder : ''),
    }),
    mentionTrigger(onMention),
    embedBehaviour(openLink),
    Collaboration.configure({ document: session.document, field: contentField }),
    CollaborationCaret.configure({ provider: session.provider, user: session.user }),
  ];
}
