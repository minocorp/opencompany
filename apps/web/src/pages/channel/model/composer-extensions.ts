import { mergeAttributes } from '@tiptap/core';
import Mention from '@tiptap/extension-mention';
import { Placeholder } from '@tiptap/extensions';
import StarterKit from '@tiptap/starter-kit';
import type { Member } from '@/entities/member';
import type { ComposerBridge } from './composer-bridge.ts';

const plainText = StarterKit.configure({
  blockquote: false,
  bold: false,
  bulletList: false,
  code: false,
  codeBlock: false,
  dropcursor: false,
  gapcursor: false,
  heading: false,
  horizontalRule: false,
  italic: false,
  link: false,
  listItem: false,
  listKeymap: false,
  orderedList: false,
  strike: false,
  trailingNode: false,
  underline: false,
});

type Pick = { items: Member[]; command: (attrs: { id: string; label: string }) => void };

export function composerExtensions(placeholder: string, bridge: ComposerBridge) {
  const show = ({ items, command }: Pick) =>
    bridge.setMenu({
      items,
      index: 0,
      pick: (member) => command({ id: member.userId, label: member.name }),
    });

  function onKeyDown({ event }: { event: KeyboardEvent }) {
    const menu = bridge.menu();
    if (!menu) return false;
    const count = menu.items.length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (count > 0) {
        const step = event.key === 'ArrowDown' ? 1 : -1;
        bridge.setMenu({ ...menu, index: (menu.index + step + count) % count });
      }
      return true;
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      const member = menu.items[menu.index];
      if (member) menu.pick(member);
      return true;
    }
    if (event.key === 'Escape') {
      bridge.setMenu(null);
      return true;
    }
    return false;
  }

  return [
    plainText,
    Placeholder.configure({ placeholder }),
    Mention.configure({
      HTMLAttributes: { class: 'rounded bg-primary/10 px-0.5 font-medium text-primary' },
      renderText: ({ node }) => `<@${node.attrs.id}>`,
      renderHTML: ({ node, options }) => [
        'span',
        mergeAttributes(options.HTMLAttributes, { 'data-mention': node.attrs.id }),
        `@${node.attrs.label}`,
      ],
      suggestion: {
        items: ({ query }) =>
          bridge
            .members()
            .filter((member) => member.name.toLowerCase().includes(query.toLowerCase()))
            .slice(0, 8),
        render: () => ({
          onStart: show,
          onUpdate: show,
          onExit: () => bridge.setMenu(null),
          onKeyDown,
        }),
      },
    }),
  ];
}

export function handleComposerKey(
  bridge: ComposerBridge,
  composing: boolean,
  event: KeyboardEvent,
) {
  if (bridge.menu() || composing || event.isComposing || event.keyCode === 229) return false;
  if (event.key === 'Enter' && !event.shiftKey) {
    bridge.submit();
    return true;
  }
  return event.key === 'Escape' && bridge.cancel();
}
