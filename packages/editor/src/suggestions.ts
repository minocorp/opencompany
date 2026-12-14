import {
  Mark,
  getMarkRange,
  type Editor,
  type JSONContent,
  type MarkdownToken,
} from '@tiptap/core';

const suggestionMarks = ['insertion', 'deletion'] as const;

type SuggestionMark = (typeof suggestionMarks)[number];

const syntax: Record<SuggestionMark, { open: string; close: string; tag: string }> = {
  insertion: { open: '{++', close: '++}', tag: 'ins' },
  deletion: { open: '{--', close: '--}', tag: 'del' },
};

const escape = (text: string) => text.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&');

function suggestion(name: SuggestionMark) {
  const { open, close, tag } = syntax[name];
  const pattern = new RegExp(`^${escape(open)}([\\s\\S]+?)${escape(close)}`);
  return Mark.create({
    name,
    inclusive: false,
    excludes: '',
    addAttributes: () => ({
      by: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-by'),
        renderHTML: (attributes) =>
          attributes['by'] ? { 'data-by': attributes['by'] as string } : {},
      },
    }),
    parseHTML: () => [{ tag: `${tag}[data-suggestion]` }],
    renderHTML: ({ HTMLAttributes }) => [tag, { ...HTMLAttributes, 'data-suggestion': name }, 0],
    markdownTokenName: name,
    markdownTokenizer: {
      name,
      level: 'inline',
      start: (source: string) => source.indexOf(open),
      tokenize: (source, _tokens, lexer) => {
        const match = pattern.exec(source);
        if (!match) return undefined;
        const inner = match[1]!;
        return { type: name, raw: match[0], text: inner, tokens: lexer.inlineTokens(inner) };
      },
    },
    parseMarkdown: (token: MarkdownToken, helpers) =>
      helpers.applyMark(name, helpers.parseInline(token.tokens ?? [])),
    renderMarkdown: (node, helpers) => `${open}${helpers.renderChildren(node)}${close}`,
  });
}

export const suggestionExtensions = () => suggestionMarks.map(suggestion);

export function suggest(markdown: string, find: string, replace: string) {
  const proposal = `${syntax.deletion.open}${find}${syntax.deletion.close}${
    replace ? `${syntax.insertion.open}${replace}${syntax.insertion.close}` : ''
  }`;
  return markdown.replace(find, () => proposal);
}

export function attributeSuggestions(content: JSONContent, by: string): JSONContent {
  return {
    ...content,
    ...(content.marks && {
      marks: content.marks.map((mark) =>
        (suggestionMarks as readonly string[]).includes(mark.type)
          ? { ...mark, attrs: { ...mark.attrs, by } }
          : mark,
      ),
    }),
    ...(content.content && {
      content: content.content.map((child) => attributeSuggestions(child, by)),
    }),
  };
}

type Range = { from: number; to: number; mark: SuggestionMark };

export function suggestionAt(editor: Editor, position = editor.state.selection.from) {
  const { doc, schema } = editor.state;
  const ranges: Range[] = [];
  const probe = (at: number) => {
    const resolved = doc.resolve(Math.max(0, Math.min(at, doc.content.size)));
    for (const mark of suggestionMarks) {
      const type = schema.marks[mark];
      if (!type) continue;
      const range = getMarkRange(resolved, type);
      if (range && !ranges.some((known) => known.mark === mark && known.from === range.from))
        ranges.push({ ...range, mark });
    }
  };
  probe(position);
  const found = ranges.length;
  for (let index = 0; index < found; index += 1) {
    probe(ranges[index]!.from - 1);
    probe(ranges[index]!.to + 1);
  }
  return ranges.length === 0 ? null : ranges.sort((left, right) => left.from - right.from);
}

export function settleSuggestion(editor: Editor, decision: 'accept' | 'reject', ranges: Range[]) {
  const { schema } = editor.state;
  editor
    .chain()
    .command(({ tr }) => {
      for (const range of [...ranges].sort((left, right) => right.from - left.from)) {
        const keep = (range.mark === 'insertion') === (decision === 'accept');
        if (keep) tr.removeMark(range.from, range.to, schema.marks[range.mark]!);
        else tr.delete(range.from, range.to);
      }
      return true;
    })
    .run();
}

export function settleAllSuggestions(editor: Editor, decision: 'accept' | 'reject') {
  const { doc } = editor.state;
  const ranges: Range[] = [];
  doc.descendants((node, position) => {
    if (!node.isText) return;
    for (const mark of node.marks) {
      const name = mark.type.name as SuggestionMark;
      if ((suggestionMarks as readonly string[]).includes(name))
        ranges.push({ from: position, to: position + node.nodeSize, mark: name });
    }
  });
  if (ranges.length > 0) settleSuggestion(editor, decision, ranges);
  return ranges.length;
}
