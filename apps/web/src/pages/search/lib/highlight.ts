import { useEffect, type RefObject } from 'react';
import { matchRanges, searchWords } from './matches.ts';

const name = 'search-match';

export function useHighlight(
  container: RefObject<HTMLElement | null>,
  query: string,
  messages: unknown,
  pages: unknown,
) {
  useEffect(() => {
    const root = container.current;
    const words = searchWords(query);
    if (!root || words.length === 0 || !('highlights' in CSS)) return;

    const ranges: Range[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const [start, end] of matchRanges(node.textContent ?? '', words)) {
        const range = new Range();
        range.setStart(node, start);
        range.setEnd(node, end);
        ranges.push(range);
      }
    }
    CSS.highlights.set(name, new Highlight(...ranges));
    return () => void CSS.highlights.delete(name);
  }, [container, query, messages, pages]);
}
