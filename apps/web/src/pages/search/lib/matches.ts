const escape = (word: string) => word.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

export function searchWords(query: string) {
  return query.split(/\s+/).filter(Boolean);
}

export function matchRanges(text: string, words: string[]): [number, number][] {
  if (words.length === 0) return [];
  const longestFirst = words.toSorted((first, second) => second.length - first.length);
  const pattern = new RegExp(longestFirst.map(escape).join('|'), 'giu');
  return Array.from(text.matchAll(pattern), ({ index, 0: match }) => [index, index + match.length]);
}
