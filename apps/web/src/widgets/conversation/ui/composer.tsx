import { EditorContent, useEditor } from '@tiptap/react';
import { PaperclipIcon, SendHorizontalIcon } from 'lucide-react';
import { useCallback, useLayoutEffect, useRef, useState, type DragEvent } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { cn } from '@opencompany/ui/lib/utils';
import type { Member } from '@/entities/member';
import type { Attachment } from '@/entities/message';
import { bodyToDoc } from '../lib/editor-doc.ts';
import { ComposerBridge, type MentionMenuState } from '../model/composer-bridge.ts';
import { composerExtensions, handleComposerKey } from '../model/composer-extensions.ts';
import type { Uploads } from '../model/uploads.ts';
import { MentionMenu } from './mention-menu.tsx';
import { UploadTray } from './upload-tray.tsx';

const filesOf = (source: { files: FileList | null } | null) => [...(source?.files ?? [])];

export function Composer({
  placeholder,
  members,
  initialBody,
  uploads,
  focusOnMount = false,
  className,
  onSubmit,
  onCancel,
  onTyping,
}: {
  placeholder: string;
  members: Member[];
  initialBody?: string;
  uploads?: Uploads;
  focusOnMount?: boolean;
  className?: string;
  onSubmit: (body: string, attachments: Attachment[]) => void;
  onCancel?: () => void;
  onTyping?: () => void;
}) {
  const [bridge] = useState(() => new ComposerBridge());
  const typing = useRef(onTyping);
  useLayoutEffect(() => {
    typing.current = onTyping;
  });
  const [menu, setMenu] = useState<MentionMenuState | null>(null);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const nameOf = (userId: string) =>
    members.find((member) => member.userId === userId)?.name ?? 'unknown';

  const editor = useEditor({
    extensions: composerExtensions(placeholder, bridge),
    content: initialBody ? bodyToDoc(initialBody, nameOf) : '',
    autofocus: focusOnMount ? 'end' : false,
    onUpdate: ({ editor: current }) => {
      if (!current.isEmpty) typing.current?.();
    },
    editorProps: {
      attributes: {
        class: 'max-h-60 min-h-9 overflow-y-auto px-3 py-2 text-sm break-words whitespace-pre-wrap',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': placeholder,
      },
      handleKeyDown: (view, event) => handleComposerKey(bridge, view.composing, event),
      handlePaste: (_view, event) => bridge.attach(filesOf(event.clipboardData)),
    },
  });

  const submit = useCallback(() => {
    const body = editor.getText({ blockSeparator: '\n' }).trim();
    const attachments = uploads?.attachments ?? [];
    if (uploads?.busy || (!body && attachments.length === 0)) return;
    onSubmit(body, attachments);
    editor.commands.clearContent();
    uploads?.clear();
  }, [editor, onSubmit, uploads]);

  const attach = uploads?.add;

  useLayoutEffect(() => {
    bridge.sync({ members, submit, cancel: onCancel, attach, showMenu: setMenu });
  }, [bridge, members, submit, onCancel, attach]);

  const dragHandlers = uploads && {
    onDragOver: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      setDragging(true);
    },
    onDragLeave: () => setDragging(false),
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      setDragging(false);
      uploads.add(filesOf(event.dataTransfer));
    },
  };

  return (
    <div
      {...dragHandlers}
      className={cn(
        'relative rounded-lg border bg-background focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50',
        dragging && 'border-ring ring-3 ring-ring/50',
        className,
      )}
    >
      {menu && <MentionMenu items={menu.items} index={menu.index} onSelect={menu.pick} />}
      {uploads && <UploadTray items={uploads.items} onRemove={uploads.remove} />}
      <div className="flex items-end gap-1 pr-1">
        {uploads && (
          <>
            <Button
              size="icon-sm"
              variant="ghost"
              className="mb-1 ml-1"
              aria-label="Attach files"
              onClick={() => picker.current?.click()}
            >
              <PaperclipIcon />
            </Button>
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              onChange={(event) => {
                uploads.add(filesOf(event.currentTarget));
                event.currentTarget.value = '';
              }}
            />
          </>
        )}
        <EditorContent editor={editor} className="min-w-0 flex-1" />
        <Button size="icon-sm" variant="ghost" className="mb-1" aria-label="Send" onClick={submit}>
          <SendHorizontalIcon />
        </Button>
      </div>
    </div>
  );
}
