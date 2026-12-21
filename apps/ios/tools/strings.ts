import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type Unit = { stringUnit?: { state: string; value: string }; variations?: Variations };
type Variations = Record<string, Record<string, Unit>>;
type Entry = { shouldTranslate?: boolean; localizations?: Record<string, Unit> };
type Catalog = { sourceLanguage: string; strings: Record<string, Entry> };

const root = new URL('../', import.meta.url).pathname;
const catalogs = ['Localization/Localizable.xcstrings', 'App/InfoPlist.xcstrings'];
const languages = ['ko'];

const specifiers = (text: string) =>
  [...text.matchAll(/%(?:\d+\$)?(lld|ld|d|@|f|\.\d+f)/g)]
    .map((match) => match[1] ?? '')
    .toSorted((a, b) => a.localeCompare(b));

const values = (unit: Unit): string[] =>
  unit.stringUnit
    ? [unit.stringUnit.state === 'translated' ? unit.stringUnit.value : '']
    : Object.values(unit.variations ?? {}).flatMap((cases) => Object.values(cases).flatMap(values));

const problems: string[] = [];

for (const path of catalogs) {
  const catalog: Catalog = JSON.parse(readFileSync(join(root, path), 'utf8'));
  for (const [key, entry] of Object.entries(catalog.strings)) {
    if (entry.shouldTranslate === false) continue;
    const source = entry.localizations?.[catalog.sourceLanguage];
    const expected = specifiers(source ? (values(source)[0] ?? key) : key).join();
    for (const language of languages) {
      const unit = entry.localizations?.[language];
      const texts = unit ? values(unit) : [];
      if (texts.length === 0 || texts.some((text) => text.trim() === '')) {
        problems.push(`${path}: "${key}" has no ${language} translation`);
      } else if (texts.some((text) => specifiers(text).join() !== expected)) {
        problems.push(`${path}: "${key}" has different placeholders in ${language}`);
      }
    }
  }
}

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
