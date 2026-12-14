import { fromMarkdown, labelMentions, toMarkdown } from '@opencompany/editor';
import { cn } from '@opencompany/ui/lib/utils';
import { useMembers } from '@/entities/member';
import { useIssueKeys, useRichEditor } from '../model/use-rich-editor.ts';
import { RichTextContent } from './rich-text-content.tsx';

type RichTextFieldProps = {
  initial: string;
  onChange: (markdown: string) => void;
  onSubmit?: () => void;
};

export function RichTextField({
  workspace,
  viewerId,
  placeholder,
  label,
  className,
  initial,
  onChange,
  onSubmit,
}: RichTextFieldProps & {
  workspace: { id: string; slug: string };
  viewerId: string;
  placeholder: string;
  label: string;
  className?: string;
}) {
  const members = useMembers(workspace.id);
  const issueKeys = useIssueKeys(workspace.id);
  const { editor, menus } = useRichEditor({
    workspace,
    placeholder,
    blocks: true,
    content: initial
      ? labelMentions(fromMarkdown(initial, { issueKeys }), (id) => members.byId.get(id)?.name)
      : '',
    editorProps: {
      attributes: { 'aria-label': label, class: cn('rich-text text-sm', className) },
      handleKeyDown: (_view, event) => {
        if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey) || !onSubmit) return false;
        onSubmit();
        return true;
      },
    },
    onUpdate: ({ editor: current }) =>
      onChange(current.isEmpty ? '' : toMarkdown(current.getJSON())),
  });
  if (!editor) return null;
  return <RichTextContent editor={editor} menus={menus} scope={{ workspace, viewerId }} />;
}
