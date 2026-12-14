import type { AnyExtension, JSONContent, MarkdownToken } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import Mention, { type MentionOptions } from '@tiptap/extension-mention';
import { TableKit } from '@tiptap/extension-table';
import StarterKit from '@tiptap/starter-kit';

export const contentField = 'default';

const mentionPattern = /^<@([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})>/i;

const PersonMention = Mention.extend({
  markdownTokenizer: {
    name: 'mention',
    level: 'inline',
    start: (source: string) => source.indexOf('<@'),
    tokenize: (source: string) => {
      const match = mentionPattern.exec(source);
      if (!match) return undefined;
      return { type: 'mention', raw: match[0], id: match[1]!.toLowerCase() };
    },
  },
  parseMarkdown: (token: MarkdownToken) => ({
    type: 'mention',
    attrs: { id: typeof token['id'] === 'string' ? token['id'] : null, label: null },
  }),
  renderMarkdown: (node: JSONContent) => `<@${String(node.attrs?.['id'] ?? '')}>`,
});

export function documentExtensions(
  options: { mention?: Partial<MentionOptions> } = {},
): AnyExtension[] {
  return [
    StarterKit.configure({ undoRedo: false, link: { openOnClick: false, autolink: true } }),
    TaskList,
    TaskItem.configure({ nested: true }),
    TableKit.configure({ table: { resizable: false } }),
    Image,
    PersonMention.configure({
      renderText: ({ node }) => `@${String(node.attrs['label'] ?? 'someone')}`,
      ...options.mention,
    }),
  ];
}
