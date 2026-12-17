import { PaperclipIcon, SendHorizontalIcon } from 'lucide-react';
import {
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { fromMarkdown, labelMentions, toMarkdown, type JSONContent } from '@opencompany/editor';
import { Button } from '@opencompany/ui/components/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { cn } from '@opencompany/ui/lib/utils';
import { useMembers } from '@/entities/member';
import type { Attachment } from '@/entities/message';
import { RichTextContent, useIssueKeys, useRichEditor } from '@/features/rich-text';
import { modifierKey } from '@/shared/lib';
import { readDraft, writeDraft } from '../model/drafts.ts';
import type { Uploads } from '../model/uploads.ts';
import { SlashAssist, type SlashSuggestion } from './slash-menu.tsx';
import { UploadTray } from './upload-tray.tsx';

const draftDelay = 300;

export type ComposerControls = { setText: (text: string) => void };

export type ComposerAssist = {
  onTextChange: (text: string) => void;
  onKeyDown: (event: KeyboardEvent) => boolean;
  suggestion: SlashSuggestion | null;
};

const filesOf = (source: { files: FileList | null } | null) => [...(source?.files ?? [])];

export function Composer({
  workspace,
  viewerId,
  placeholder,
  initialBody,
  uploads,
  focusOnMount = false,
  variant = 'chat',
  className,
  onSubmit,
  onCancel,
  onTyping,
  onEditLast,
  draft,
  assist,
  ref,
}: {
  workspace: { id: string; slug: string };
  viewerId: string;
  placeholder: string;
  initialBody?: string;
  uploads?: Uploads;
  focusOnMount?: boolean;
  variant?: 'chat' | 'comment' | 'edit';
  className?: string;
  onSubmit: (body: string, attachments: Attachment[], text: string) => boolean | void;
  onCancel?: () => void;
  onTyping?: () => void;
  onEditLast?: () => boolean;
  draft?: string;
  assist?: ComposerAssist;
  ref?: Ref<ComposerControls>;
}) {
  const members = useMembers(workspace.id);
  const issueKeys = useIssueKeys(workspace.id);
  const [dragging, setDragging] = useState(false);
  const [empty, setEmpty] = useState(true);
  const [startingBody] = useState(() => initialBody ?? (draft ? readDraft(draft) : ''));
  const draftTimer = useRef<number | undefined>(undefined);
  const picker = useRef<HTMLInputElement>(null);
  const handlers = useRef({
    submit: () => {},
    cancel: onCancel,
    typing: onTyping,
    editLast: onEditLast,
    uploads,
    assist,
  });

  const { editor, menus } = useRichEditor({
    workspace,
    placeholder,
    content: startingBody
      ? labelMentions(
          fromMarkdown(startingBody, { issueKeys }),
          (userId) => members.byId.get(userId)?.name,
        )
      : '',
    autofocus: focusOnMount ? 'end' : false,
    onUpdate: ({ editor: current }) => {
      setEmpty(current.isEmpty);
      handlers.current.assist?.onTextChange(current.getText());
      if (!current.isEmpty && !current.getText().startsWith('/')) handlers.current.typing?.();
      if (!draft) return;
      window.clearTimeout(draftTimer.current);
      draftTimer.current = window.setTimeout(
        () => writeDraft(draft, current.isEmpty ? '' : toMarkdown(current.getJSON())),
        draftDelay,
      );
    },
    editorProps: {
      attributes: {
        class: cn(
          'rich-text max-h-72 overflow-y-auto text-md break-words',
          variant === 'comment' ? 'min-h-16 px-3 py-2' : 'min-h-7 px-2.5 py-0.75',
        ),
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': placeholder,
      },
      handleKeyDown: (view, event) => {
        if (menus.links.current() || view.composing || event.isComposing) return false;
        if (handlers.current.assist?.onKeyDown(event)) return true;
        const submitKey =
          variant === 'comment'
            ? event.key === 'Enter' && (event.metaKey || event.ctrlKey)
            : event.key === 'Enter' && !event.shiftKey;
        if (submitKey && !(variant !== 'comment' && isInCode(view.state.selection.$from))) {
          handlers.current.submit();
          return true;
        }
        if (
          event.key === 'ArrowUp' &&
          view.state.doc.textContent === '' &&
          view.state.doc.childCount === 1 &&
          handlers.current.editLast?.()
        )
          return true;
        if (event.key === 'Escape' && handlers.current.cancel) {
          handlers.current.cancel();
          return true;
        }
        return false;
      },
      handlePaste: (_view, event) => {
        const files = filesOf(event.clipboardData);
        if (!handlers.current.uploads || files.length === 0) return false;
        handlers.current.uploads.add(files);
        return true;
      },
    },
  });

  const submit = () => {
    if (!editor) return;
    const body = editor.isEmpty ? '' : toMarkdown(editor.getJSON());
    const attachments = uploads?.attachments ?? [];
    if (uploads?.busy || (!body && attachments.length === 0 && variant !== 'edit')) return;
    if (onSubmit(body, attachments, commandText(editor.getJSON())) === false) return;
    window.clearTimeout(draftTimer.current);
    if (draft) writeDraft(draft, '');
    editor.commands.clearContent();
    uploads?.clear();
  };

  /** The editor is named by its placeholder, such as "Message #general". */
  useLayoutEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const attributes = editor.options.editorProps.attributes;
    if (typeof attributes !== 'object' || attributes['aria-label'] === placeholder) return;
    editor.setOptions({
      editorProps: {
        ...editor.options.editorProps,
        attributes: { ...attributes, 'aria-label': placeholder },
      },
    });
  }, [editor, placeholder]);

  useLayoutEffect(() => {
    handlers.current = {
      submit,
      cancel: onCancel,
      typing: onTyping,
      editLast: onEditLast,
      uploads,
      assist,
    };
  });

  useImperativeHandle(
    ref,
    () => ({
      setText: (text: string) => {
        editor
          ?.chain()
          .setContent(
            text
              ? { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }
              : '',
            { emitUpdate: true },
          )
          .focus('end')
          .run();
      },
    }),
    [editor],
  );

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

  const blank = empty && !uploads?.items.length;

  const attach = uploads && (
    <>
      <Button
        size="icon-sm"
        variant="ghost"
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
  );

  const Layout = layouts[variant];

  return (
    <div
      {...dragHandlers}
      className={cn(
        'relative rounded-xl bg-field transition-[background-color,box-shadow] field-focus',
        dragging && 'bg-info/10',
        className,
      )}
    >
      {assist && <SlashAssist suggestion={assist.suggestion} members={members.byId} />}
      {uploads && <UploadTray items={uploads.items} onRemove={uploads.remove} />}
      <Layout
        content={
          editor && (
            <RichTextContent
              editor={editor}
              menus={menus}
              scope={{ workspace, viewerId }}
              className="min-w-0 flex-1"
            />
          )
        }
        attach={attach}
        blank={blank}
        onSubmit={submit}
        onCancel={onCancel}
      />
    </div>
  );
}

type LayoutProps = {
  content: ReactNode;
  attach: ReactNode;
  blank: boolean;
  onSubmit: () => void;
  onCancel: (() => void) | undefined;
};

function EditLayout({ content, onSubmit, onCancel }: LayoutProps) {
  return (
    <>
      {content}
      <div className="flex justify-end gap-1.5 px-2 pb-2">
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" onClick={onSubmit}>
          Save
        </Button>
      </div>
    </>
  );
}

function CommentLayout({ content, attach, blank, onSubmit }: LayoutProps) {
  return (
    <>
      {content}
      <div className="flex items-center gap-2 pr-2 pb-2 pl-1.5">
        {attach}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="sm"
                variant={blank ? 'ghost' : 'default'}
                disabled={blank}
                className="ml-auto"
                onClick={onSubmit}
              />
            }
          >
            Comment
          </TooltipTrigger>
          <TooltipContent>{modifierKey}Enter</TooltipContent>
        </Tooltip>
      </div>
    </>
  );
}

function ChatLayout({ content, attach, blank, onSubmit }: LayoutProps) {
  return (
    <div className="flex items-end gap-1 px-0.5 py-1.5">
      {attach}
      {content}
      <Button
        size="icon-sm"
        variant={blank ? 'ghost' : 'default'}
        disabled={blank}
        aria-label="Send"
        onClick={onSubmit}
      >
        <SendHorizontalIcon />
      </Button>
    </div>
  );
}

const layouts = { edit: EditLayout, comment: CommentLayout, chat: ChatLayout };

function isInCode(position: { parent: { type: { name: string } } }) {
  return position.parent.type.name === 'codeBlock';
}

function commandText(node: JSONContent): string {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'mention') return `<@${String(node.attrs?.['id'] ?? '')}>`;
  if (node.type === 'issueReference') return String(node.attrs?.['identifier'] ?? '');
  if (node.type === 'hardBreak') return '\n';
  return (node.content ?? []).map(commandText).join(node.type === 'doc' ? '\n' : '');
}
