import { afterEach, beforeEach, expect, test, vi } from 'vite-plus/test';
import { draftKey, readDraft, writeDraft } from './drafts.ts';

let stored: Map<string, string>;

beforeEach(() => {
  stored = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  });
});

afterEach(() => vi.unstubAllGlobals());

test('keeps each person their own draft on a shared browser', () => {
  writeDraft(draftKey('ana', 'channel', null), 'from ana');
  expect(readDraft(draftKey('ana', 'channel', null))).toBe('from ana');
  expect(readDraft(draftKey('ben', 'channel', null))).toBe('');
});

test('does not hand an unowned draft from before drafts were kept per person to anyone', () => {
  stored.set('opencompany:draft:channel', 'whose?');
  expect(readDraft(draftKey('ben', 'channel', null))).toBe('');
});

test('forgets a draft once it is emptied', () => {
  writeDraft(draftKey('ana', 'channel', 'thread'), 'reply');
  writeDraft(draftKey('ana', 'channel', 'thread'), '');
  expect([...stored.keys()]).toEqual([]);
});
