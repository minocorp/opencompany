import { getSchema, type JSONContent } from '@tiptap/core';
import { MarkdownManager } from '@tiptap/markdown';
import { prosemirrorJSONToYXmlFragment, yXmlFragmentToProsemirrorJSON } from '@tiptap/y-tiptap';
import * as Y from 'yjs';
import { contentField, documentExtensions, withIssueKeys } from './extensions.ts';
import { attributeSuggestions } from './suggestions.ts';

const extensions = documentExtensions();
const schema = getSchema(extensions);
const markdown = new MarkdownManager({ extensions });

const emptyDocument: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] };

export function contentOf(document: Y.Doc): JSONContent {
  const fragment = document.getXmlFragment(contentField);
  return fragment.length === 0 ? emptyDocument : yXmlFragmentToProsemirrorJSON(fragment);
}

export function replaceContent(document: Y.Doc, content: JSONContent) {
  const node = schema.nodeFromJSON(content);
  node.check();
  const fragment = document.getXmlFragment(contentField);
  document.transact(() => {
    fragment.delete(0, fragment.length);
    prosemirrorJSONToYXmlFragment(schema, node.toJSON(), fragment);
  });
}

export function appendContent(document: Y.Doc, content: JSONContent) {
  const added = elementsOf(content);
  const fragment = document.getXmlFragment(contentField);
  let end = fragment.length;
  while (end > 0 && isBlankElement(fragment.get(end - 1))) end -= 1;
  fragment.insert(end, added);
}

function elementsOf(content: JSONContent) {
  const node = schema.nodeFromJSON(content);
  node.check();
  const scratch = new Y.Doc();
  const fragment = scratch.getXmlFragment(contentField);
  prosemirrorJSONToYXmlFragment(schema, node.toJSON(), fragment);
  return fragment.toArray().map((element) => element.clone() as Y.XmlElement);
}

const isBlankElement = (element: Y.XmlElement | Y.XmlText) =>
  element instanceof Y.XmlElement &&
  element.nodeName === 'paragraph' &&
  element.toArray().every((child) => child instanceof Y.XmlText && child.length === 0);

const isBlank = (node: JSONContent) => node.type === 'paragraph' && !node.content?.length;

function trimBlank(nodes: JSONContent[]) {
  let start = 0;
  let end = nodes.length;
  while (start < end && isBlank(nodes[start]!)) start += 1;
  while (end > start && isBlank(nodes[end - 1]!)) end -= 1;
  return nodes.slice(start, end);
}

type Block = { element: Y.XmlElement; type: string; markdown: string };

export function blocksOf(document: Y.Doc): Block[] {
  const fragment = document.getXmlFragment(contentField);
  const nodes = contentOf(document).content ?? [];
  return fragment.toArray().flatMap((element, index) =>
    element instanceof Y.XmlElement
      ? [
          {
            element,
            type: element.nodeName,
            markdown: toMarkdown({ type: 'doc', content: [nodes[index] ?? {}] }),
          },
        ]
      : [],
  );
}

export function markdownBlocks(
  source: string,
  options: { issueKeys?: string[]; suggestedBy?: string } = {},
) {
  if (source.trim() === '') return [];
  const parsed = fromMarkdown(source, options);
  return elementsOf(
    options.suggestedBy ? attributeSuggestions(parsed, options.suggestedBy) : parsed,
  );
}

export const toMarkdown = (content: JSONContent) =>
  markdown.serialize({ ...content, content: trimBlank(content.content ?? []) }).trim();

export function fromMarkdown(
  source: string,
  { issueKeys = [] }: { issueKeys?: string[] } = {},
): JSONContent {
  const parsed = withIssueKeys(issueKeys, () => markdown.parse(source));
  return parsed.content?.length ? parsed : emptyDocument;
}

const blockTypes = new Set([
  'paragraph',
  'heading',
  'codeBlock',
  'blockquote',
  'listItem',
  'taskItem',
  'tableRow',
  'horizontalRule',
]);

export function plainText(content: JSONContent): string {
  const parts: string[] = [];
  const walk = (node: JSONContent) => {
    if (node.type === 'text' && node.text) parts.push(node.text);
    else if (node.type === 'mention') parts.push(`@${String(node.attrs?.['label'] ?? '')}`);
    else if (node.type === 'issueReference') parts.push(String(node.attrs?.['identifier'] ?? ''));
    else if (node.type === 'hardBreak') parts.push('\n');
    for (const child of node.content ?? []) walk(child);
    if (node.type && blockTypes.has(node.type)) parts.push('\n');
  };
  walk(content);
  return parts
    .join('')
    .replaceAll(/\n{2,}/g, '\n')
    .trim();
}

export function mentionedIds(content: JSONContent): string[] {
  const ids = new Set<string>();
  const walk = (node: JSONContent) => {
    if (node.type === 'mention' && typeof node.attrs?.['id'] === 'string')
      ids.add(node.attrs['id']);
    for (const child of node.content ?? []) walk(child);
  };
  walk(content);
  return [...ids];
}

export function labelMentions(content: JSONContent, nameOf: (id: string) => string | undefined) {
  const walk = (node: JSONContent): JSONContent => ({
    ...node,
    ...(node.type === 'mention' && {
      attrs: { ...node.attrs, label: nameOf(String(node.attrs?.['id'])) ?? 'someone' },
    }),
    ...(node.content && { content: node.content.map(walk) }),
  });
  return walk(content);
}
