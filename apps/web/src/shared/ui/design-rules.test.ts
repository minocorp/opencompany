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

/** Each JSX opening tag in a file, up to its closing `>` outside braces and quotes. */
function openingTags(source: string) {
  return [...source.matchAll(/<([A-Za-z][\w.]*)/g)].map((match) => {
    let index = match.index + match[0].length;
    let depth = 0;
    for (; index < source.length; index += 1) {
      const char = source[index];
      if (char === '{') depth += 1;
      else if (char === '}') depth -= 1;
      else if (depth === 0 && (char === '"' || char === "'"))
        index = source.indexOf(char, index + 1);
      else if (depth === 0 && char === '>') break;
    }
    return {
      name: match[1]!.split('.').at(-1)!,
      text: source.slice(match.index, index),
      at: match.index,
    };
  });
}

const classConstants = new Map(
  everything.flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/const (\w+) =\s*'([^']*)'/g)].map(
      ([, name, value]) => [name!, value!] as const,
    ),
  ),
);

function controlsWithoutOutline(files: string[]) {
  const control = /^(?:input|textarea|button|select|a|Link)$|(?:Input|Textarea|Search|Button)$/;
  const removesOutline = /(?:^|[\s'"`])outline-(?:none|hidden)\b/;
  return files.flatMap((file) => {
    const source = readFileSync(file, 'utf8');
    return openingTags(source)
      .filter(({ name, text }) => control.test(name) && !text.includes('tabIndex={-1}'))
      .filter(({ text }) => {
        const constant = /className=\{(\w+)\}/.exec(text)?.[1];
        return (
          removesOutline.test(text) || removesOutline.test(classConstants.get(constant ?? '') ?? '')
        );
      })
      .map(({ at }) => `${relative(root, file)}:${source.slice(0, at).split('\n').length}`);
  });
}

test('app spacing and sizes come from the scale, not pixel values', () => {
  expect(offenders(sources(app), /-\[-?[0-9.]+px\]/)).toEqual([]);
});

test('focus uses the one outline from globals.css', () => {
  expect(
    offenders(
      everything,
      /focus(?:-visible|-within)?\]?:(?:after:|before:)?(?:ring-(?!0\b)|outline-(?:none|hidden))|ring-sidebar-ring/,
    ),
  ).toEqual([]);
});

test('controls people focus keep a focus style', () => {
  expect(controlsWithoutOutline(everything)).toEqual([]);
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
