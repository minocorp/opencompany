import { afterEach, describe, expect, it } from 'vite-plus/test';
import { applyPatches, PatchError } from './patch.ts';

describe('applyPatches', () => {
  afterEach(() => {
    delete (Object.prototype as Record<string, unknown>)['polluted'];
  });

  it('applies add, replace and remove', () => {
    const document = { spec: { elements: { a: { text: 'one' } }, list: [1, 2] } };
    expect(
      applyPatches(document, [
        { op: 'replace', path: '/spec/elements/a/text', value: 'two' },
        { op: 'add', path: '/spec/list/-', value: 3 },
        { op: 'remove', path: '/spec/list/0' },
      ]),
    ).toEqual({ spec: { elements: { a: { text: 'two' } }, list: [2, 3] } });
    expect(document.spec.elements.a.text).toBe('one');
  });

  it('never walks into the prototype of an object', () => {
    for (const path of ['/__proto__/polluted', '/spec/__proto__/polluted']) {
      expect(() =>
        applyPatches({ spec: { elements: {} } }, [{ op: 'add', path, value: true }]),
      ).toThrow(PatchError);
      expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
    }
  });
});
