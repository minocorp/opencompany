import { expect, test } from 'vite-plus/test';
import { peersFrom, samePeers } from './peers.ts';

const ada = { id: 'user-ada', name: 'Ada', color: '#f00' };
const lin = { id: 'user-lin', name: 'Lin', color: '#0f0' };

test('peers leave out this tab, states without a user and repeat tabs of one person', () => {
  const states = new Map([
    [1, { user: ada }],
    [2, { user: lin }],
    [3, {}],
    [4, { user: lin }],
  ]);
  expect(peersFrom(states, 1)).toEqual([{ clientId: 2, ...lin }]);
});

test('a cursor move leaves the same peers', () => {
  const states = new Map([[2, { user: lin }]]);
  expect(samePeers(peersFrom(states, 1), peersFrom(states, 1))).toBe(true);
});

test('a peer joining, leaving or renaming is a change', () => {
  const before = peersFrom(new Map([[2, { user: lin }]]), 1);
  expect(samePeers(before, [])).toBe(false);
  expect(samePeers(before, peersFrom(new Map([[2, { user: { ...lin, name: 'Lin K' } }]]), 1))).toBe(
    false,
  );
  expect(
    samePeers(
      before,
      peersFrom(
        new Map([
          [2, { user: lin }],
          [5, { user: ada }],
        ]),
        1,
      ),
    ),
  ).toBe(false);
});
