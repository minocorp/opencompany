import { EditorContent, useEditor } from '@tiptap/react';
import { SendHorizontalIcon } from 'lucide-react';
import { useCallback, useLayoutEffect, useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { cn } from '@opencompany/ui/lib/utils';
import type { Member } from '@/entities/member';
import { bodyToDoc } from '../lib/editor-doc.ts';
import { ComposerBridge, type MentionMenuState } from '../model/composer-bridge.ts';
import { composerExtensions, handleComposerKey } from '../model/composer-extensions.ts';
import { MentionMenu } from './mention-menu.tsx';

export function Composer({
  placeholder,
  members,
  initialBody,
  focusOnMount = false,
  className,
  onSubmit,
  onCancel,
}: {
  placeholder: string;
  members: Member[];
  initialBody?: string;
  focusOnMount?: boolean;
  className?: string;
  onSubmit: (body: string) => void;
  onCancel?: () => void;
}) {
  const [bridge] = useState(() => new ComposerBridge());
  const [menu, setMenu] = useState<MentionMenuState | null>(null);
  const nameOf = (userId: string) =>
    members.find((member) => member.userId === userId)?.name ?? 'unknown';

  const editor = useEditor({
    extensions: composerExtensions(placeholder, bridge),
    content: initialBody ? bodyToDoc(initialBody, nameOf) : '',
    autofocus: focusOnMount ? 'end' : false,
    editorProps: {
      attributes: {
        class: 'max-h-60 min-h-9 overflow-y-auto px-3 py-2 text-sm break-words whitespace-pre-wrap',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': placeholder,
      },
      handleKeyDown: (view, event) => handleComposerKey(bridge, view.composing, event),
    },
  });

  const submit = useCallback(() => {
    const body = editor.getText({ blockSeparator: '\n' }).trim();
    if (!body) return;
    onSubmit(body);
    editor.commands.clearContent();
  }, [editor, onSubmit]);

  useLayoutEffect(() => {
    bridge.sync({ members, submit, cancel: onCancel, showMenu: setMenu });
  }, [bridge, members, submit, onCancel]);

  return (
    <div
      className={cn(
        'relative flex items-end gap-1 rounded-lg border bg-background pr-1 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50',
        className,
      )}
    >
      {menu && <MentionMenu items={menu.items} index={menu.index} onSelect={menu.pick} />}
      <EditorContent editor={editor} className="min-w-0 flex-1" />
      <Button size="icon-sm" variant="ghost" className="mb-1" aria-label="Send" onClick={submit}>
        <SendHorizontalIcon />
      </Button>
    </div>
  );
}
