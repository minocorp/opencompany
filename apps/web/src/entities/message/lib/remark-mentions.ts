import { mentionPattern } from './mentions.ts';

type Node = {
  type: string;
  value?: string;
  children?: Node[];
  data?: { hName: string; hProperties: Record<string, string> };
};

const issuePattern = /\b[A-Z][A-Z0-9]{0,4}-\d+\b/g;

const tokenPattern = new RegExp(`${mentionPattern.source}|${issuePattern.source}`, 'gi');

export function remarkMentions() {
  return (tree: Node) => {
    walk(tree);
  };
}

function walk(node: Node) {
  if (!node.children || node.type === 'link') return;
  node.children = node.children.flatMap((child) => {
    if (child.type === 'text' && child.value) return split(child.value);
    walk(child);
    return [child];
  });
}

function split(value: string): Node[] {
  const nodes: Node[] = [];
  let last = 0;
  for (const match of value.matchAll(tokenPattern)) {
    const [token, userId] = match;
    const reference = !userId && /^[A-Z][A-Z0-9]*-\d+$/.test(token);
    if (!userId && !reference) continue;
    if (match.index > last) nodes.push({ type: 'text', value: value.slice(last, match.index) });
    nodes.push({
      type: userId ? 'mention' : 'issueReference',
      children: [],
      data: {
        hName: 'span',
        hProperties: userId ? { dataMention: userId.toLowerCase() } : { dataIssue: token },
      },
    });
    last = match.index + token.length;
  }
  if (last < value.length) nodes.push({ type: 'text', value: value.slice(last) });
  return nodes;
}
