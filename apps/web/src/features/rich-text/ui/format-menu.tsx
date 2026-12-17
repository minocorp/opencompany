import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import {
  BoldIcon,
  CodeIcon,
  ItalicIcon,
  LinkIcon,
  StrikethroughIcon,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { modifierKey } from '@/shared/lib';

type Mark = 'bold' | 'italic' | 'strike' | 'code';

const marks: { mark: Mark; label: string; icon: LucideIcon; keys: string }[] = [
  { mark: 'bold', label: 'Bold', icon: BoldIcon, keys: 'B' },
  { mark: 'italic', label: 'Italic', icon: ItalicIcon, keys: 'I' },
  { mark: 'strike', label: 'Strikethrough', icon: StrikethroughIcon, keys: '⇧S' },
  { mark: 'code', label: 'Code', icon: CodeIcon, keys: 'E' },
];

const focusOnMount = (element: HTMLElement | null) => element?.focus();

export function FormatMenu({ editor }: { editor: Editor }) {
  const [linking, setLinking] = useState<string | null>(null);
  const active = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive('bold'),
      italic: current.isActive('italic'),
      strike: current.isActive('strike'),
      code: current.isActive('code'),
      link: current.isActive('link'),
      href: String(current.getAttributes('link')['href'] ?? ''),
    }),
  });

  const saveLink = (href: string) => {
    const chain = editor.chain().focus().extendMarkRange('link');
    (href.trim() ? chain.setLink({ href: href.trim() }) : chain.unsetLink()).run();
    setLinking(null);
  };

  return (
    <BubbleMenu
      editor={editor}
      shouldShow={({ editor: current, state }) =>
        current.isEditable &&
        !state.selection.empty &&
        !current.isActive('codeBlock') &&
        !current.isActive('image')
      }
      options={{ placement: 'top', onHide: () => setLinking(null) }}
      className="flex items-center gap-0.5 rounded-lg bg-popover p-1 shadow-popover"
    >
      {linking === null ? (
        <>
          {marks.map(({ mark, label, icon: Icon, keys }) => (
            <Tooltip key={mark}>
              <TooltipTrigger
                render={
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={label}
                    aria-pressed={active[mark]}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => editor.chain().focus().toggleMark(mark).run()}
                  />
                }
              >
                <Icon />
              </TooltipTrigger>
              <TooltipContent>
                {label} {modifierKey}
                {keys}
              </TooltipContent>
            </Tooltip>
          ))}
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Link"
            aria-pressed={active.link}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setLinking(active.href)}
          >
            <LinkIcon />
          </Button>
        </>
      ) : (
        <input
          aria-label="Link address"
          placeholder="Paste a link, or leave empty to remove"
          className="field-focus h-7 w-72 rounded-md bg-transparent px-2 text-sm"
          value={linking}
          ref={focusOnMount}
          onChange={(event) => setLinking(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              saveLink(linking);
            }
            if (event.key === 'Escape') {
              event.preventDefault();
              setLinking(null);
              editor.commands.focus();
            }
          }}
        />
      )}
    </BubbleMenu>
  );
}
