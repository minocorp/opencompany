import { useEffect, type RefObject } from 'react';

const name = 'search-match';

export function useHighlight(
  container: RefObject<HTMLElement | null>,
  query: string,
  version: unknown,
) {
  useEffect(() => {
    const root = container.current;
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!root || words.length === 0 || !('highlights' in CSS)) return;

    const ranges: Range[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.toLowerCase() ?? '';
      for (const word of words) {
        for (
          let index = text.indexOf(word);
          index !== -1;
          index = text.indexOf(word, index + word.length)
        ) {
          const range = new Range();
          range.setStart(node, index);
          range.setEnd(node, index + word.length);
          ranges.push(range);
        }
      }
    }
    CSS.highlights.set(name, new Highlight(...ranges));
    return () => void CSS.highlights.delete(name);
  }, [container, query, version]);
}
