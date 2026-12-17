import { CornerLeftUpIcon } from 'lucide-react';
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@opencompany/ui/components/command';
import {
  ancestorsOf,
  descendantIds,
  DocumentIcon,
  documentTitle,
  type DocumentSummary,
} from '@/entities/document';

/** Every word typed must appear in the page's title or in one of the pages above it. */
const matches = (keywords: string[] | undefined, search: string) => {
  const haystack = (keywords ?? []).join(' ').toLowerCase();
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => haystack.includes(word));
};

export function MoveDialog({
  document,
  documents,
  open,
  onOpenChange,
  onMove,
}: {
  document: DocumentSummary;
  documents: DocumentSummary[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onMove: (parentId: string | null) => void;
}) {
  const excluded = descendantIds(documents, document.id);
  const targets = documents.filter(
    (candidate) => !excluded.has(candidate.id) && candidate.id !== document.parentId,
  );
  const choose = (parentId: string | null) => {
    onMove(parentId);
    onOpenChange(false);
  };
  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Move ${documentTitle(document)}`}
      description="Pick the page to move it into"
    >
      <Command filter={(_, search, keywords) => (matches(keywords, search) ? 1 : 0)}>
        <CommandInput placeholder="Move to…" />
        <CommandList>
          <CommandEmpty>No pages found</CommandEmpty>
          <CommandGroup>
            {document.parentId && (
              <CommandItem value="top-level" keywords={['top level']} onSelect={() => choose(null)}>
                <CornerLeftUpIcon /> Top level
              </CommandItem>
            )}
            {targets.map((target) => {
              const parents = ancestorsOf(documents, target.id).map(documentTitle);
              return (
                <CommandItem
                  key={target.id}
                  value={target.id}
                  keywords={[documentTitle(target), ...parents]}
                  onSelect={() => choose(target.id)}
                >
                  <DocumentIcon document={target} />
                  <span className="truncate">{documentTitle(target)}</span>
                  {parents.length > 0 && (
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">
                      {parents.join(' / ')}
                    </span>
                  )}
                </CommandItem>
              );
            })}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
