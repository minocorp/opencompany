import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../../../', import.meta.url).pathname;
const tokens = readFileSync(join(root, 'packages/ui/src/styles/tokens.css'), 'utf8');
const catalog = join(
  root,
  'apps/ios/Packages/OpenCompanyKit/Sources/OpenCompanyUI/Colors.xcassets',
);

const names = [
  'background',
  'foreground',
  'card',
  'popover',
  'primary',
  'primary-foreground',
  'secondary',
  'muted',
  'muted-foreground',
  'accent',
  'border',
  'field',
  'ring',
  'destructive',
  'success',
  'warning',
  'info',
  'highlight',
  'status-backlog',
  'status-todo',
  'status-progress',
  'status-paused',
  'status-done',
  'status-canceled',
  'sidebar',
  'sidebar-accent',
  'chart-1',
  'chart-2',
  'chart-3',
  'chart-4',
  'chart-5',
];

function block(selector: string) {
  const start = tokens.indexOf(`${selector} {`);
  return tokens.slice(start, tokens.indexOf('\n}', start));
}

function read(source: string, name: string) {
  const match = new RegExp(`--${name}:\\s*oklch\\(([^)]+)\\)`).exec(source);
  if (!match) throw new Error(`--${name} is not an oklch color`);
  const [color, alpha] = match[1]!.split('/').map((part) => part.trim());
  const [l, c, h] = color!.split(/\s+/).map(Number) as [number, number, number];
  return { l, c, h, a: alpha ? Number.parseFloat(alpha) / (alpha.endsWith('%') ? 100 : 1) : 1 };
}

function displayP3({ l, c, h }: { l: number; c: number; h: number }) {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const lms = [
    l + 0.3963377774 * a + 0.2158037573 * b,
    l - 0.1055613458 * a - 0.0638541728 * b,
    l - 0.0894841775 * a - 1.291485548 * b,
  ].map((value) => value ** 3) as [number, number, number];
  const srgb = [
    4.0767416621 * lms[0] - 3.3077115913 * lms[1] + 0.2309699292 * lms[2],
    -1.2684380046 * lms[0] + 2.6097574011 * lms[1] - 0.3413193965 * lms[2],
    -0.0041960863 * lms[0] - 0.7034186147 * lms[1] + 1.707614701 * lms[2],
  ] as [number, number, number];
  const p3 = [
    0.8224621209 * srgb[0] + 0.1775378791 * srgb[1],
    0.0331941989 * srgb[0] + 0.9668058011 * srgb[1],
    0.0170826307 * srgb[0] + 0.0723974407 * srgb[1] + 0.9105199286 * srgb[2],
  ];
  return p3.map((linear) => {
    const clamped = Math.min(1, Math.max(0, linear));
    const encoded = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055;
    return encoded.toFixed(4);
  });
}

function entry(color: ReturnType<typeof read>, dark: boolean) {
  const [red, green, blue] = displayP3(color);
  return {
    ...(dark && { appearances: [{ appearance: 'luminosity', value: 'dark' }] }),
    color: {
      'color-space': 'display-p3',
      components: { alpha: color.a.toFixed(3), blue, green, red },
    },
    idiom: 'universal',
  };
}

const light = block(':root');
const dark = block('.dark');
rmSync(catalog, { recursive: true, force: true });
mkdirSync(catalog, { recursive: true });
const info = { info: { author: 'xcode', version: 1 } };
writeFileSync(join(catalog, 'Contents.json'), `${JSON.stringify(info, null, 2)}\n`);
for (const name of names) {
  const folder = join(catalog, `${name}.colorset`);
  mkdirSync(folder);
  const contents = {
    colors: [entry(read(light, name), false), entry(read(dark, name), true)],
    ...info,
  };
  writeFileSync(join(folder, 'Contents.json'), `${JSON.stringify(contents, null, 2)}\n`);
}
