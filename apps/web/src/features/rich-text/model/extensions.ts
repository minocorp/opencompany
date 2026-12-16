import { Extension, InputRule, type AnyExtension, type Editor } from '@tiptap/core';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { Placeholder } from '@tiptap/extensions';
import { common, createLowlight } from 'lowlight';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { ReactNodeViewRenderer } from '@tiptap/react';
import Suggestion from '@tiptap/suggestion';
import { documentExtensions } from '@opencompany/editor';
import { IssueView } from '../ui/issue-view.tsx';
import { MentionView } from '../ui/mention-view.tsx';
import { matches, slashItems } from '../lib/slash-items.ts';
import { editorBehaviour } from './behaviour.ts';
import type { ImageTarget } from './images.ts';
import { pickImages } from './images.ts';
import type { LinkSource } from './link-source.ts';
import type { MenuItem, MenuStore } from './menu-store.ts';
import { renderInto, runItem } from './suggestion-render.ts';

const lowlight = createLowlight(common);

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

function issueShortcut(issueKeys: () => string[]) {
  return Extension.create({
    name: 'issueShortcut',
    addInputRules() {
      return [
        new InputRule({
          find: /(?<![\w-])(([A-Z][A-Z0-9]*)-\d+)\s$/,
          handler: ({ state, range, match }) => {
            if (!issueKeys().includes(match[2]!)) return null;
            const node = state.schema.nodes['issueReference']!.create({ identifier: match[1] });
            state.tr.replaceWith(range.from, range.to, [node, state.schema.text(' ')]);
            return undefined;
          },
        }),
      ];
    },
  });
}

const placeholderKey = new PluginKey<string>('placeholderText');

function placeholderText(initial: string) {
  return Extension.create({
    name: 'placeholderText',
    addProseMirrorPlugins() {
      return [
        new Plugin<string>({
          key: placeholderKey,
          state: {
            init: () => initial,
            apply: (tr, value) => (tr.getMeta(placeholderKey) as string | undefined) ?? value,
          },
        }),
      ];
    },
  });
}

export function setPlaceholder(editor: Editor, text: string) {
  if (placeholderKey.getState(editor.state) !== text)
    editor.view.dispatch(editor.state.tr.setMeta(placeholderKey, text));
}

export type RichTextMenus = { blocks: MenuStore; links: MenuStore };

export function richTextExtensions({
  menus,
  links,
  blocks,
  issueKeys,
  placeholder,
  images,
  openLink,
  collaborative,
}: {
  menus: RichTextMenus;
  links: LinkSource;
  blocks: boolean;
  issueKeys: () => string[];
  placeholder: string;
  images: ImageTarget | undefined;
  openLink: (href: string) => void;
  collaborative: boolean;
}): AnyExtension[] {
  const blockItems = slashItems(
    images ? (editor: Editor) => pickImages(editor, images) : undefined,
  );
  return [
    ...documentExtensions({
      collaborative,
      codeBlock: CodeBlockLowlight.configure({ lowlight, defaultLanguage: null }),
      mention: { suggestion: { allow: () => false } },
      nodeViews: {
        mention: ReactNodeViewRenderer(MentionView),
        issueReference: ReactNodeViewRenderer(IssueView),
      },
    }),
    placeholderText(placeholder),
    Placeholder.configure({
      placeholder: ({ editor, node }) =>
        node.type.name === 'heading' ? 'Heading' : (placeholderKey.getState(editor.state) ?? ''),
    }),
    menuTrigger('linkMenu', '@', menus.links, links),
    ...(blocks
      ? [
          menuTrigger('blockMenu', '/', menus.blocks, (query) =>
            blockItems.filter((item) => matches(item.label, query)),
          ),
        ]
      : []),
    issueShortcut(issueKeys),
    editorBehaviour({ openLink, images }),
  ];
}
