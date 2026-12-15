import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { expect, test } from 'vite-plus/test';

const root = join(import.meta.dirname, '../../../../..');
const app = join(root, 'apps/web/src');
const components = join(root, 'packages/ui/src/components');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return entry.name.endsWith('.tsx') && !entry.name.includes('.stories.') ? [path] : [];
  });
}

function offenders(files: string[], pattern: RegExp) {
  return files.flatMap((file) =>
    readFileSync(file, 'utf8')
      .split('\n')
      .flatMap((line, index) =>
        pattern.test(line) ? [`${relative(root, file)}:${index + 1}`] : [],
      ),
  );
}

const everything = [...sources(app), ...sources(components)];

test('app spacing and sizes come from the scale, not pixel values', () => {
  expect(offenders(sources(app), /-\[-?[0-9.]+px\]/)).toEqual([]);
});

test('focus uses the one outline from globals.css', () => {
  expect(offenders(everything, /focus-visible:ring-(?!0)|ring-sidebar-ring/)).toEqual([]);
});

test('no invisible borders push content off its line', () => {
  expect(offenders(everything, /\bborder-transparent\b/)).toEqual([]);
});

test('pinned row controls center themselves instead of a fixed top', () => {
  expect(offenders(everything, /peer-data-\[size=[a-z]+\]\/menu-button:top-/)).toEqual([]);
});

test('open menus and drop targets are a fill, not a ring', () => {
  expect(offenders(sources(app), /(in-data-popup-open|data-open):ring-/)).toEqual([]);
});
