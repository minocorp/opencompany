export function CodeText({ text, highlighted }: { text: string; highlighted: string | null }) {
  if (highlighted === null) return <code>{text}</code>;
  return <code dangerouslySetInnerHTML={{ __html: highlighted }} />;
}
