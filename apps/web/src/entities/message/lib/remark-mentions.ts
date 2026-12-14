import { mentionPattern } from './mentions.ts';

type Node = {
  type: string;
  value?: string;
  children?: Node[];
  data?: { hName: string; hProperties: Record<string, string> };
};

export function remarkMentions() {
  return (tree: Node) => {
    walk(tree);
  };
}

function walk(node: Node) {
  if (!node.children) return;
  node.children = node.children.flatMap((child) => {
    if (child.type === 'text' && child.value) return split(child.value);
    walk(child);
    return [child];
  });
}

function split(value: string): Node[] {
  const nodes: Node[] = [];
  let last = 0;
  for (const match of value.matchAll(mentionPattern)) {
    if (match.index > last) nodes.push({ type: 'text', value: value.slice(last, match.index) });
    nodes.push({
      type: 'mention',
      children: [],
      data: { hName: 'span', hProperties: { dataMention: match[1]!.toLowerCase() } },
    });
    last = match.index + match[0].length;
  }
  if (last < value.length) nodes.push({ type: 'text', value: value.slice(last) });
  return nodes;
}
