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
  p: ({ children }) => <p className="break-words whitespace-pre-wrap">{children}</p>,
  ul: ({ children }) => <ul className="list-disc pl-5">{children}</ul>,
  ol: ({ children, start }) => (
    <ol className="list-decimal pl-5" start={start}>
      {children}
    </ol>
  ),
  blockquote: ({ children }) => (
    <blockquote className="border-l-2 pl-3 text-muted-foreground">{children}</blockquote>
  ),
  pre: ({ children }) => (
    <pre className="overflow-x-auto rounded-md bg-muted p-3 font-mono text-[0.8125rem] [&>code]:bg-transparent [&>code]:p-0">
      {children}
    </pre>
  ),
  code: ({ children }) => (
    <code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.8125rem]">{children}</code>
  ),
  h1: heading,
  h2: heading,
  h3: heading,
  h4: heading,
  h5: heading,
  h6: heading,
  table: ({ children }) => (
    <table className="border-collapse text-sm [&_td]:border [&_td]:px-2 [&_th]:border [&_th]:px-2">
      {children}
    </table>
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
    <div className="space-y-1.5 text-sm leading-relaxed">
      <Markdown remarkPlugins={plugins} rehypePlugins={rehypePlugins} components={components}>
        {body}
      </Markdown>
    </div>
  );
}
