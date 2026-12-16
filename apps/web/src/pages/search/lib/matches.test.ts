import { expect, test } from 'vite-plus/test';
import { matchRanges, searchWords } from './matches.ts';

test('ranges point into the original text when lowercasing changes its length', () => {
  const text = 'İstanbul is';
  const ranges = matchRanges(text, ['is']);
  expect(ranges).toEqual([[9, 11]]);
  expect(ranges.every(([, end]) => end <= text.length)).toBe(true);
});

test('words match without regard to case', () => {
  expect(matchRanges('Deploy deploy DEPLOY', ['deploy'])).toEqual([
    [0, 6],
    [7, 13],
    [14, 20],
  ]);
});

test('words are matched literally', () => {
  expect(matchRanges('a.b axb (c)', ['a.b', '(c)'])).toEqual([
    [0, 3],
    [8, 11],
  ]);
});

test('the longer of two overlapping words wins', () => {
  expect(matchRanges('release', ['re', 'release'])).toEqual([[0, 7]]);
});

test('a query splits into its words', () => {
  expect(searchWords('  launch   plan ')).toEqual(['launch', 'plan']);
  expect(matchRanges('anything', searchWords('   '))).toEqual([]);
});
