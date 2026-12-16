import { describe, expect, it } from 'vite-plus/test';
import { nextCursor, placeInPages } from './pages.ts';

const item = (id: string) => ({ id });
const ids = (pages: { id: string }[][]) => pages.map((page) => page.map(({ id }) => id));

describe('placeInPages', () => {
  it('replaces an item it already holds', () => {
    const replaced = { id: 'b', body: 'edited' };
    const pages = placeInPages(
      [
        [
          { id: 'c', body: '' },
          { id: 'b', body: '' },
        ],
      ],
      replaced,
      'newest-first',
      50,
    );
    expect(pages[0]![1]).toBe(replaced);
  });

  it('puts a newer item first when the newest come first', () => {
    expect(ids(placeInPages([[item('b'), item('a')]], item('c'), 'newest-first', 50))).toEqual([
      ['c', 'b', 'a'],
    ]);
  });

  it('puts an item between newer and older ones', () => {
    expect(
      ids(
        placeInPages(
          [
            [item('e'), item('d')],
            [item('b'), item('a')],
          ],
          item('c'),
          'newest-first',
          2,
        ),
      ),
    ).toEqual([
      ['e', 'd'],
      ['c', 'b', 'a'],
    ]);
  });

  it('keeps out an item older than every loaded one while older pages remain', () => {
    const pages = [[item('c'), item('b')]];
    expect(placeInPages(pages, item('a'), 'newest-first', 2)).toBe(pages);
  });

  it('adds an item older than every loaded one once nothing older remains', () => {
    expect(ids(placeInPages([[item('c'), item('b')]], item('a'), 'newest-first', 50))).toEqual([
      ['c', 'b', 'a'],
    ]);
  });

  it('keeps replies in order when the newest come last', () => {
    expect(ids(placeInPages([[item('a'), item('c')]], item('b'), 'oldest-first', 100))).toEqual([
      ['a', 'b', 'c'],
    ]);
    expect(ids(placeInPages([[item('a')]], item('b'), 'oldest-first', 100))).toEqual([['a', 'b']]);
  });

  it('starts an empty list', () => {
    expect(ids(placeInPages([[]], item('a'), 'newest-first', 50))).toEqual([['a']]);
  });
});

describe('nextCursor', () => {
  it('still offers older history after a live item grows a full page', () => {
    const full = Array.from({ length: 3 }, (_, index) => item(String(3 - index)));
    expect(nextCursor(full, 3)).toBe('1');
    expect(nextCursor([item('4'), ...full], 3)).toBe('1');
    expect(nextCursor(full.slice(1), 3)).toBeUndefined();
  });
});
