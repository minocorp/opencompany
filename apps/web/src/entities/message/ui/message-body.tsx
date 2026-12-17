import type { ReactNode } from 'react';
import Markdown, { type Components, type Options } from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import remarkGfm from 'remark-gfm';
import { remarkMentions } from '../lib/remark-mentions.ts';

const plugins = [remarkGfm, remarkMentions];
const rehypePlugins: Options['rehypePlugins'] = [[rehypeHighlight, { detect: true }]];

const heading = ({ children }: { children?: ReactNode }) => (
  <p className="font-semibold">{children}</p>
);

const base: Components = {
  p: ({ children }) => <p className="whitespace-pre-wrap">{children}</p>,
  ul: ({ children }) => <ul className="list-disc pl-5">{children}</ul>,
  ol: ({ children, start }) => (
    <ol className="list-decimal pl-5" start={start}>
      {children}
    </ol>
  ),
  blockquote: ({ children }) => (
    <blockquote className="pl-4 text-muted-foreground">{children}</blockquote>
  ),
  pre: ({ children }) => (
    <pre className="overflow-x-auto rounded-md bg-muted p-3 font-mono text-code [&>code]:bg-transparent [&>code]:p-0">
      {children}
    </pre>
  ),
  code: ({ children }) => (
    <code className="rounded bg-muted px-1 py-0.5 font-mono text-code">{children}</code>
  ),
  h1: heading,
  h2: heading,
  h3: heading,
  h4: heading,
  h5: heading,
  h6: heading,
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm [&_td]:px-2 [&_td]:py-1 [&_th]:bg-muted [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_th]:font-medium [&_tr:nth-child(even)]:bg-muted/40">
        {children}
      </table>
    </div>
  ),
};

const anchor = (href: string | undefined, children: ReactNode) => (
  <a
    href={href}
    className="text-primary underline underline-offset-2"
    target="_blank"
    rel="noreferrer"
  >
    {children}
  </a>
);

export function MessageBody({
  body,
  mention,
  reference = (identifier) => identifier,
  link,
}: {
  body: string;
  mention: (userId: string) => ReactNode;
  reference?: (identifier: string) => ReactNode;
  link?: (href: string, children: ReactNode) => ReactNode;
}) {
  const components: Components = {
    ...base,
    a: ({ href, children }) => (href && link?.(href, children)) ?? anchor(href, children),
    span: ({ children, className, ...props }) => {
      const data = props as Record<string, unknown>;
      const userId = data['data-mention'];
      const identifier = data['data-issue'];
      if (typeof userId === 'string') return mention(userId);
      if (typeof identifier === 'string') return reference(identifier);
      return <span className={className}>{children}</span>;
    },
  };
  return (
    <div className="space-y-1.5 text-md break-words">
      <Markdown remarkPlugins={plugins} rehypePlugins={rehypePlugins} components={components}>
        {body}
      </Markdown>
    </div>
  );
}
