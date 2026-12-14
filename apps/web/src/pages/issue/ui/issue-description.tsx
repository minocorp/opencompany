import { useEffect, useRef, useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { Textarea } from '@opencompany/ui/components/textarea';
import { useUpdateIssue, type Issue } from '@/entities/issue';
import { useMembers } from '@/entities/member';
import { MessageBody } from '@/entities/message';

export function IssueDescription({ issue, workspaceId }: { issue: Issue; workspaceId: string }) {
  const update = useUpdateIssue();
  const members = useMembers(workspaceId);
  const [draft, setDraft] = useState<string | null>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const editing = draft !== null;

  useEffect(() => {
    if (editing) editor.current?.focus();
  }, [editing]);

  if (draft !== null) {
    const save = () => {
      if (draft !== issue.description) update(issue, { description: draft });
      setDraft(null);
    };
    return (
      <div className="grid gap-2">
        <Textarea
          aria-label="Description"
          ref={editor}
          className="min-h-40 resize-y"
          placeholder="Add a description… (Markdown supported)"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setDraft(null);
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) save();
          }}
        />
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
            Cancel
          </Button>
          <Button size="sm" onClick={save}>
            Save
          </Button>
        </div>
      </div>
    );
  }

  return (
    <button
      type="button"
      className="-mx-2 rounded-md px-2 py-1 text-left hover:bg-muted/40"
      aria-label="Edit description"
      onClick={() => setDraft(issue.description)}
    >
      {issue.description ? (
        <MessageBody
          body={issue.description}
          mention={(userId) => (
            <span className="font-medium text-primary">
              @{members.byId.get(userId)?.name ?? 'someone'}
            </span>
          )}
        />
      ) : (
        <span className="text-sm text-muted-foreground">Add a description…</span>
      )}
    </button>
  );
}
