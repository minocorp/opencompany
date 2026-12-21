import { expect, test } from 'vite-plus/test';
import { embeddedSource } from './sources.ts';

const origin = 'https://chat.example.com';

test('files on this server load through the app', () => {
  expect(embeddedSource('/files/abc/photo%201.jpg', origin)).toBe(
    'opencompany-file:/files/abc/photo%201.jpg',
  );
  expect(embeddedSource(`${origin}/files/abc/plan.png?v=2`, origin)).toBe(
    'opencompany-file:/files/abc/plan.png?v=2',
  );
});

test('other images load as they are', () => {
  expect(embeddedSource('https://images.example.org/cat.gif', origin)).toBe(
    'https://images.example.org/cat.gif',
  );
  expect(embeddedSource('data:image/png;base64,AAAA', origin)).toBe('data:image/png;base64,AAAA');
  expect(embeddedSource(null, origin)).toBe('');
});
