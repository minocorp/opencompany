import type { JSONContent } from '@tiptap/core';
import { mentionPattern } from '@/entities/message';

export function bodyToDoc(body: string, nameOf: (userId: string) => string): JSONContent {
  return { type: 'doc', content: body.split('\n').map((line) => paragraph(line, nameOf)) };
}

function paragraph(line: string, nameOf: (userId: string) => string): JSONContent {
  const content: JSONContent[] = [];
  let last = 0;
  for (const match of line.matchAll(mentionPattern)) {
    if (match.index > last) content.push({ type: 'text', text: line.slice(last, match.index) });
    const id = match[1]!.toLowerCase();
    content.push({ type: 'mention', attrs: { id, label: nameOf(id) } });
    last = match.index + match[0].length;
  }
  if (last < line.length) content.push({ type: 'text', text: line.slice(last) });
  return content.length > 0 ? { type: 'paragraph', content } : { type: 'paragraph' };
}
