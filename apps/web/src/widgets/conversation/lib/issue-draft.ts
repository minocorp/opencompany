const titleLength = 120;

const escapeMarkdown = (text: string) => text.replaceAll(/[\\`*_~[\]<>]/g, '\\$&');

export function issueDraft({ text, author, link }: { text: string; author: string; link: string }) {
  const lines = text.trim().split('\n');
  const firstLine = (lines[0] ?? '').replaceAll(/[*_~`#>]/g, '').trim();
  return {
    title: firstLine.length > titleLength ? `${firstLine.slice(0, titleLength)}…` : firstLine,
    description: `${lines.map((line) => `> ${line}`).join('\n')}\n\nFrom [a message by ${escapeMarkdown(author)}](${link})`,
  };
}
