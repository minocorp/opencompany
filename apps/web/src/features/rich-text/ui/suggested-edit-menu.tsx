import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import { CheckIcon, XIcon } from 'lucide-react';
import { settleSuggestion, suggestionAt } from '@opencompany/editor';
import { Button } from '@opencompany/ui/components/button';
import { unknownPerson, useMembers } from '@/entities/member';
import { useRichTextScope } from '../model/scope.ts';

export function SuggestedEditMenu({ editor }: { editor: Editor }) {
  const members = useMembers(useRichTextScope().workspace.id);
  const suggestion = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const ranges = suggestionAt(current);
      if (!ranges) return null;
      const by = current.state.doc
        .nodeAt(ranges[0]!.from)
        ?.marks.find((mark) => mark.type.name === ranges[0]!.mark)?.attrs['by'];
      return { ranges, by: typeof by === 'string' ? by : null };
    },
  });
  const author = suggestion?.by ? members.byId.get(suggestion.by)?.name : undefined;
  return (
    <BubbleMenu
      editor={editor}
      pluginKey="suggestedEdit"
      shouldShow={({ editor: current }) => current.isEditable && suggestionAt(current) !== null}
      options={{ placement: 'bottom' }}
      className="flex items-center gap-1 rounded-lg bg-popover p-1 pl-2 text-xs shadow-popover"
    >
      <span className="text-muted-foreground">Suggested by {author ?? unknownPerson}</span>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 gap-1"
        onClick={() => suggestion && settleSuggestion(editor, 'accept', suggestion.ranges)}
      >
        <CheckIcon className="size-3.5" />
        Accept
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 gap-1"
        onClick={() => suggestion && settleSuggestion(editor, 'reject', suggestion.ranges)}
      >
        <XIcon className="size-3.5" />
        Reject
      </Button>
    </BubbleMenu>
  );
}
