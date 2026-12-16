import { expect, test } from 'vite-plus/test';
import { issueDraft } from './issue-draft.ts';

const link = 'https://app.example/acme/c/1?message=2';

test('quotes the message and titles the issue with its first line', () => {
  expect(issueDraft({ text: '# Login fails\nafter reset\n', author: 'Ada', link })).toEqual({
    title: 'Login fails',
    description: `> # Login fails\n> after reset\n\nFrom [a message by Ada](${link})`,
  });
});

test('keeps an author name from breaking the link', () => {
  const { description } = issueDraft({ text: 'hi', author: 'Bob] [*x*', link });
  expect(description.endsWith(`From [a message by Bob\\] \\[\\*x\\*](${link})`)).toBe(true);
});

test('shortens a long title', () => {
  expect(issueDraft({ text: 'a'.repeat(130), author: 'Ada', link }).title).toBe(
    `${'a'.repeat(120)}…`,
  );
});
