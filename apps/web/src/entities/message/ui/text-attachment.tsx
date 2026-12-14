import { useQuery } from '@tanstack/react-query';
import { DownloadIcon, FileTextIcon, Maximize2Icon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { cn } from '@opencompany/ui/lib/utils';
import { formatBytes } from '@/shared/lib';
import { fileTextQuery } from '../api/file-text.ts';
import type { Attachment } from '../api/messages.ts';
import { fileUrl } from '../lib/files.ts';
import { highlightCode } from '../lib/highlight.ts';
import { useCodeLanguage } from '../model/code-language.ts';
import { CodeText } from './code-text.tsx';
import { LanguageMenu } from './language-menu.tsx';

const inlineBytes = 50 * 1024;
const visibleLines = 8;
const shortLines = 12;

export function TextAttachment({ file, onOpen }: { file: Attachment; onOpen: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const [language, setLanguage] = useCodeLanguage(file);
  const { data, isError } = useQuery(fileTextQuery(file, inlineBytes));
  const text = data?.text.replace(/\n+$/, '') ?? '';
  const lines = text.split('\n');
  const short = data !== undefined && data.remaining === 0 && lines.length <= shortLines;
  const clipped = !short && !expanded;
  const shown = clipped ? lines.slice(0, visibleLines).join('\n') : text;

  return (
    <div className="w-full max-w-2xl overflow-hidden rounded-lg border">
      <div className="flex h-9 items-center gap-2 border-b bg-muted/40 pr-1 pl-3">
        <FileTextIcon className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 truncate text-sm font-medium">{file.name}</span>
        <span className="shrink-0 text-xs text-muted-foreground">{formatBytes(file.size)}</span>
        <span className="flex-1" />
        <LanguageMenu language={language} onChange={setLanguage} />
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={`Open ${file.name}`}
          className="text-muted-foreground"
          onClick={onOpen}
        >
          <Maximize2Icon />
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          className="text-muted-foreground"
          render={
            <a href={fileUrl(file)} download={file.name} aria-label={`Download ${file.name}`} />
          }
        >
          <DownloadIcon />
        </Button>
      </div>
      {isError ? (
        <p className="px-3 py-2 text-sm text-muted-foreground">Preview unavailable.</p>
      ) : (
        <pre
          className={cn(
            'hljs min-h-9 overflow-x-auto px-3 py-2 font-mono text-[0.8125rem] leading-relaxed',
            expanded && 'max-h-96 overflow-y-auto',
            clipped && 'mask-b-from-40%',
          )}
        >
          {data && <CodeText text={shown} highlighted={highlightCode(shown, language)} />}
        </pre>
      )}
      {data && !short && (
        <div className="flex items-center gap-2 border-t px-3 py-1.5 text-xs text-muted-foreground">
          <button
            type="button"
            className="font-medium text-foreground hover:underline"
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? 'Show less' : 'Show more'}
          </button>
          {expanded && data.remaining > 0 && (
            <>
              <span aria-hidden>·</span>
              <span>Showing the first {formatBytes(inlineBytes)}</span>
              <button type="button" className="ml-auto hover:text-foreground" onClick={onOpen}>
                Open full file
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
