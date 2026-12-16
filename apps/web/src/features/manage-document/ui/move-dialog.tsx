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
  descendantIds,
  DocumentIcon,
  documentTitle,
  type DocumentSummary,
} from '@/entities/document';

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
      <Command>
        <CommandInput placeholder="Move to…" />
        <CommandList>
          <CommandEmpty>No pages found</CommandEmpty>
          <CommandGroup>
            {document.parentId && (
              <CommandItem value="top level" onSelect={() => choose(null)}>
                <CornerLeftUpIcon /> Top level
              </CommandItem>
            )}
            {targets.map((target) => (
              <CommandItem
                key={target.id}
                value={`${documentTitle(target)} ${target.id}`}
                onSelect={() => choose(target.id)}
              >
                <DocumentIcon document={target} />
                <span className="truncate">{documentTitle(target)}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
