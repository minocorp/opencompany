import {
  Node,
  type AnyExtension,
  type JSONContent,
  type MarkdownToken,
  type NodeViewRenderer,
} from '@tiptap/core';
import Image from '@tiptap/extension-image';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import Mention, { type MentionOptions } from '@tiptap/extension-mention';
import { TableKit } from '@tiptap/extension-table';
import StarterKit from '@tiptap/starter-kit';
import { suggestionExtensions } from './suggestions.ts';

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

let issuePatterns: { anywhere: RegExp; leading: RegExp } | null = null;

export function withIssueKeys<Result>(keys: string[], parse: () => Result): Result {
  const alternatives = keys
    .map((key) => key.replaceAll(/[^A-Z0-9]/g, ''))
    .filter(Boolean)
    .join('|');
  issuePatterns = alternatives
    ? {
        anywhere: new RegExp(`(?<![\\w-])(?:${alternatives})-\\d+(?![\\w-])`),
        leading: new RegExp(`^(?:${alternatives})-\\d+(?![\\w-])`),
      }
    : null;
  try {
    return parse();
  } finally {
    issuePatterns = null;
  }
}

function issueReference() {
  return Node.create({
    name: 'issueReference',
    group: 'inline',
    inline: true,
    atom: true,
    selectable: true,
    addAttributes: () => ({
      identifier: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-issue'),
        renderHTML: (attributes) => ({ 'data-issue': attributes['identifier'] as string }),
      },
    }),
    parseHTML: () => [{ tag: 'span[data-issue]' }],
    renderHTML: ({ node, HTMLAttributes }) => [
      'span',
      HTMLAttributes,
      String(node.attrs['identifier'] ?? ''),
    ],
    renderText: ({ node }) => String(node.attrs['identifier'] ?? ''),
    markdownTokenizer: {
      name: 'issueReference',
      level: 'inline',
      start: (source: string) => (issuePatterns ? source.search(issuePatterns.anywhere) : -1),
      tokenize: (source: string) => {
        const match = issuePatterns?.leading.exec(source);
        if (!match) return undefined;
        return { type: 'issueReference', raw: match[0], identifier: match[0] };
      },
    },
    parseMarkdown: (token: MarkdownToken) => ({
      type: 'issueReference',
      attrs: { identifier: typeof token['identifier'] === 'string' ? token['identifier'] : null },
    }),
    renderMarkdown: (node: JSONContent) => String(node.attrs?.['identifier'] ?? ''),
  });
}

type ExtensionOptions = {
  mention?: Partial<MentionOptions>;
  nodeViews?: {
    mention?: NodeViewRenderer;
    issueReference?: NodeViewRenderer;
    image?: NodeViewRenderer;
  };
  collaborative?: boolean;
  codeBlock?: AnyExtension;
};

export function documentExtensions(options: ExtensionOptions = {}): AnyExtension[] {
  const views = options.nodeViews ?? {};
  const reference = issueReference();
  const mention = views.mention
    ? PersonMention.extend({ addNodeView: () => views.mention! })
    : PersonMention;
  return [
    StarterKit.configure({
      ...(options.collaborative && { undoRedo: false }),
      ...(options.codeBlock && { codeBlock: false }),
      link: { openOnClick: false, autolink: true },
    }),
    ...(options.codeBlock ? [options.codeBlock] : []),
    TaskList,
    TaskItem.configure({ nested: true }),
    TableKit.configure({ table: { resizable: false } }),
    views.image ? Image.extend({ addNodeView: () => views.image! }) : Image,
    mention.configure({
      renderText: ({ node }) => `@${String(node.attrs['label'] ?? 'someone')}`,
      ...options.mention,
    }),
    views.issueReference
      ? reference.extend({ addNodeView: () => views.issueReference! })
      : reference,
    ...suggestionExtensions(),
  ];
}
