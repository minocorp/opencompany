import { z } from 'zod';

export const Patch = z.discriminatedUnion('op', [
  z.object({ op: z.literal('add'), path: z.string(), value: z.json() }),
  z.object({ op: z.literal('replace'), path: z.string(), value: z.json() }),
  z.object({ op: z.literal('remove'), path: z.string() }),
]);

export type Patch = z.infer<typeof Patch>;

type Json = z.core.util.JSONType;

export class PatchError extends Error {}

const copy = <Value>(value: Value): Value => JSON.parse(JSON.stringify(value)) as Value;

function segmentsOf(path: string) {
  if (path === '') return [];
  if (!path.startsWith('/')) throw new PatchError(`${path} is not a JSON Pointer`);
  const segments = path
    .slice(1)
    .split('/')
    .map((segment) => segment.replaceAll('~1', '/').replaceAll('~0', '~'));
  if (segments.includes('__proto__')) throw new PatchError(`${path} is not allowed`);
  return segments;
}

function indexIn(list: Json[], segment: string, adding: boolean) {
  if (adding && segment === '-') return list.length;
  if (!/^\d+$/.test(segment)) throw new PatchError(`${segment} is not an index`);
  const index = Number(segment);
  if (index > list.length || (!adding && index === list.length))
    throw new PatchError(`${segment} is past the end`);
  return index;
}

export function applyPatches<Document extends Json>(
  document: Document,
  patches: Patch[],
): Document {
  let root = copy(document) as Json;
  for (const patch of patches) {
    const segments = segmentsOf(patch.path);
    const last = segments.pop();
    if (last === undefined) {
      if (patch.op === 'remove') throw new PatchError('Cannot remove the whole document');
      root = copy(patch.value);
      continue;
    }
    let parent = root;
    for (const segment of segments) {
      const next: Json | undefined = Array.isArray(parent)
        ? parent[indexIn(parent, segment, false)]
        : parent && typeof parent === 'object' && Object.hasOwn(parent, segment)
          ? parent[segment]
          : undefined;
      if (next === undefined || next === null || typeof next !== 'object')
        throw new PatchError(`${patch.path} does not exist`);
      parent = next;
    }
    if (Array.isArray(parent)) {
      const index = indexIn(parent, last, patch.op === 'add');
      if (patch.op === 'add') parent.splice(index, 0, copy(patch.value));
      else if (patch.op === 'replace') parent[index] = copy(patch.value);
      else parent.splice(index, 1);
    } else if (parent && typeof parent === 'object') {
      if (patch.op !== 'add' && !Object.hasOwn(parent, last))
        throw new PatchError(`${patch.path} does not exist`);
      if (patch.op === 'remove') delete parent[last];
      else parent[last] = copy(patch.value);
    } else throw new PatchError(`${patch.path} does not exist`);
  }
  return root as Document;
}
