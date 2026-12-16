import { expect, test } from 'vite-plus/test';
import * as Y from 'yjs';
import { appendContent, contentOf, fromMarkdown, replaceContent, toMarkdown } from './content.ts';
import { contentField } from './extensions.ts';

const markdownOf = (document: Y.Doc) => toMarkdown(contentOf(document));

test('append adds to the end and keeps what someone types at the same time', () => {
  const server = new Y.Doc();
  replaceContent(server, fromMarkdown('First paragraph'));
  const person = new Y.Doc();
  Y.applyUpdate(person, Y.encodeStateAsUpdate(server));

  const paragraph = person.getXmlFragment(contentField).get(0) as Y.XmlElement;
  const text = paragraph.get(0) as Y.XmlText;
  text.insert(text.length, ', edited');
  appendContent(server, fromMarkdown('Appended'));

  Y.applyUpdate(server, Y.encodeStateAsUpdate(person));
  Y.applyUpdate(person, Y.encodeStateAsUpdate(server));
  expect(markdownOf(server)).toBe('First paragraph, edited\n\nAppended');
  expect(markdownOf(person)).toBe(markdownOf(server));
});

test('append keeps what someone types into the empty paragraph at the end', () => {
  const server = new Y.Doc();
  replaceContent(server, {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'First' }] },
      { type: 'paragraph' },
    ],
  });
  const person = new Y.Doc();
  Y.applyUpdate(person, Y.encodeStateAsUpdate(server));

  const trailing = person.getXmlFragment(contentField).get(1) as Y.XmlElement;
  trailing.insert(0, [new Y.XmlText('Typed at the end')]);
  appendContent(server, fromMarkdown('Appended'));

  Y.applyUpdate(server, Y.encodeStateAsUpdate(person));
  Y.applyUpdate(person, Y.encodeStateAsUpdate(server));
  expect(markdownOf(server)).toBe('First\n\nAppended\n\nTyped at the end');
  expect(markdownOf(person)).toBe(markdownOf(server));
});

test('append leaves existing blocks in place', () => {
  const document = new Y.Doc();
  replaceContent(document, fromMarkdown('One\n\nTwo'));
  const first = document.getXmlFragment(contentField).get(0);
  appendContent(document, fromMarkdown('Three'));
  expect(document.getXmlFragment(contentField).get(0)).toBe(first);
  expect(markdownOf(document)).toBe('One\n\nTwo\n\nThree');
});
