import { useQuery } from '@tanstack/react-query';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Spinner } from '@opencompany/ui/components/spinner';
import { cn } from '@opencompany/ui/lib/utils';
import { formatBytes } from '@/shared/lib';
import type { Attachment } from '../api/messages.ts';
import { fileTextQuery } from '../api/file-text.ts';
import { useCodeLanguage } from '../model/code-language.ts';
import { highlightCode } from '../lib/highlight.ts';
import { CodeText } from './code-text.tsx';

const previewBytes = 512 * 1024;

function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        cell += '"';
        index++;
      } else if (character === '"') quoted = false;
      else cell += character;
    } else if (character === '"') quoted = true;
    else if (character === ',') {
      row.push(cell);
      cell = '';
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && text[index + 1] === '\n') index++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += character;
  }
  if (cell || row.length > 0) rows.push([...row, cell]);
  return rows;
}

function CodeView({ text, language }: { text: string; language: string }) {
  return (
    <pre className="hljs px-5 py-4 font-mono text-[0.8125rem] leading-relaxed">
      <CodeText text={text} highlighted={highlightCode(text, language)} />
    </pre>
  );
}

function CsvView({ text }: { text: string }) {
  const [header = [], ...rows] = parseCsv(text);
  return (
    <table className="w-full border-collapse text-sm">
      <thead className="sticky top-0 bg-muted">
        <tr>
          {header.map((cell, index) => (
            <th key={index} className="border-b px-3 py-2 text-left font-medium whitespace-nowrap">
              {cell}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, rowIndex) => (
          <tr key={rowIndex} className="border-b last:border-0">
            {row.map((cell, index) => (
              <td key={index} className="px-3 py-1.5 align-top whitespace-pre-wrap">
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function MarkdownView({ text }: { text: string }) {
  return (
    <article className="px-10 py-8 text-sm leading-relaxed [&_a]:text-primary [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_h1]:mt-2 [&_h1]:mb-3 [&_h1]:text-2xl [&_h1]:font-semibold [&_h2]:mt-5 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-semibold [&_h3]:mt-4 [&_h3]:mb-2 [&_h3]:font-semibold [&_li]:my-0.5 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-3 [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-muted [&_pre]:p-3 [&_table]:my-3 [&_td]:border [&_td]:px-2 [&_th]:border [&_th]:px-2 [&_ul]:list-disc [&_ul]:pl-6">
      <Markdown remarkPlugins={[remarkGfm]}>{text}</Markdown>
    </article>
  );
}

const sheetWidths = { csv: 'max-w-6xl', markdown: 'max-w-3xl', text: 'max-w-4xl' } as const;

export function TextDocument({
  file,
  kind,
  onDismiss,
}: {
  file: Attachment;
  kind: 'text' | 'markdown' | 'csv';
  onDismiss: () => void;
}) {
  const { data, isError } = useQuery(fileTextQuery(file, previewBytes));
  const [language] = useCodeLanguage(file);
  return (
    <div
      role="presentation"
      className="flex size-full items-center justify-center pb-6"
      onClick={(event) => event.target === event.currentTarget && onDismiss()}
    >
      {isError && <p className="text-sm text-white/70">This file couldn’t be opened.</p>}
      {!isError && !data && <Spinner className="size-6 text-white/70" />}
      {data && (
        <div
          className={cn(
            'flex max-h-full w-full flex-col overflow-hidden rounded-xl border bg-background text-foreground shadow-2xl',
            sheetWidths[kind],
          )}
        >
          {data.remaining > 0 && (
            <p className="shrink-0 border-b bg-muted/50 px-5 py-2 text-xs text-muted-foreground">
              Showing the first {formatBytes(previewBytes)} of {formatBytes(file.size)}. Download
              the file to see the rest.
            </p>
          )}
          <div className="min-h-0 overflow-auto">
            {kind === 'csv' ? (
              <CsvView text={data.text} />
            ) : kind === 'markdown' ? (
              <MarkdownView text={data.text} />
            ) : (
              <CodeView text={data.text} language={language} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
