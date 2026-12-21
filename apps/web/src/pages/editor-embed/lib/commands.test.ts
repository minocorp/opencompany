import { Editor } from '@tiptap/core';
import { expect, test } from 'vite-plus/test';
import { documentExtensions } from '@opencompany/editor';
import { applyFormat, blockOf, insertMention, runCommand, sameState, stateOf } from './commands.ts';

const ada = { id: '0190f2d4-8a3b-7c1d-9e2f-3a4b5c6d7e8f', name: 'Ada' };

function editorWith(text: string) {
  const editor = new Editor({
    element: null,
    extensions: documentExtensions(),
    content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] },
  });
  editor.commands.selectAll();
  return editor;
}

test('format commands toggle marks and blocks the way the web toolbar does', () => {
  const editor = editorWith('Ship it');
  applyFormat(editor, 'bold');
  applyFormat(editor, 'italic');
  expect(stateOf(editor).marks).toEqual(['bold', 'italic']);
  applyFormat(editor, 'bold');
  expect(stateOf(editor).marks).toEqual(['italic']);
  applyFormat(editor, 'heading2');
  expect(blockOf(editor)).toBe('heading2');
  applyFormat(editor, 'heading2');
  expect(blockOf(editor)).toBe('paragraph');
  applyFormat(editor, 'taskList');
  expect(blockOf(editor)).toBe('taskList');
  applyFormat(editor, 'taskList');
  applyFormat(editor, 'codeBlock');
  expect(blockOf(editor)).toBe('codeBlock');
});

test('state reports the marks and block under the cursor and spots no change', () => {
  const editor = editorWith('Draft');
  applyFormat(editor, 'strike');
  applyFormat(editor, 'blockquote');
  const state = stateOf(editor);
  expect(state).toEqual({ marks: ['strike'], block: 'blockquote', canUndo: false, canRedo: false });
  expect(sameState(state, stateOf(editor))).toBe(true);
  expect(sameState(null, state)).toBe(false);
  applyFormat(editor, 'code');
  expect(sameState(state, stateOf(editor))).toBe(false);
});

test('mentions replace the typed query with the same node the web inserts', () => {
  const editor = editorWith('Hi @ad');
  insertMention(editor, { from: 4, to: 7 }, ada);
  expect(editor.getJSON().content?.[0]?.content).toEqual([
    { type: 'text', text: 'Hi ' },
    { type: 'mention', attrs: { id: ada.id, label: 'Ada', mentionSuggestionChar: '@' } },
    { type: 'text', text: ' ' },
  ]);
});

test('issues and images go in at the cursor', () => {
  const editor = editorWith('See ');
  editor.commands.setTextSelection(5);
  runCommand(editor, {
    type: 'insertIssue',
    issue: { id: 'issue-1', identifier: 'ENG-12', title: 'Crash' },
  });
  runCommand(editor, { type: 'insertImage', file: { id: 'file-1', name: 'floor plan.png' } });
  const json = JSON.stringify(editor.getJSON());
  expect(json).toContain('{"type":"issueReference","attrs":{"identifier":"ENG-12"}}');
  expect(json).toContain('"src":"/files/file-1/floor%20plan.png"');
  expect(json).toContain('"alt":"floor plan.png"');
});

test('messages that are not commands change nothing', () => {
  const editor = editorWith('Same');
  expect(runCommand(editor, { type: 'socket.opened', id: 'socket' })).toBe(false);
});
