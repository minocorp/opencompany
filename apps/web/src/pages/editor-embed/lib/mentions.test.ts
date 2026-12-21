import { expect, test } from 'vite-plus/test';
import { trackMentions } from './mentions.ts';
import type { EditorMessage, Person } from './protocol.ts';

test('the app hears each new query once and picks for the open one', () => {
  const posted: EditorMessage[] = [];
  const mentions = trackMentions({
    post: (message) => posted.push(message),
    listen: () => () => {},
  });
  const picked: Person[] = [];
  const insert = (person: Person) => picked.push(person);
  mentions.update({ query: '', insert });
  mentions.update({ query: 'a', insert });
  mentions.update({ query: 'a', insert });
  expect(mentions.insert({ id: 'user-ada', name: 'Ada' })).toBe(true);
  mentions.update(null);
  expect(mentions.insert({ id: 'user-lin', name: 'Lin' })).toBe(false);
  expect(posted).toEqual([
    { type: 'mention', query: '' },
    { type: 'mention', query: 'a' },
    { type: 'mention', query: null },
  ]);
  expect(picked).toEqual([{ id: 'user-ada', name: 'Ada' }]);
});
