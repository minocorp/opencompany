import { EditorContent, useEditor } from '@tiptap/react';
import { useEffect, useMemo, useState } from 'react';
import { runCommand } from '../lib/commands.ts';
import type { Host } from '../lib/host.ts';
import { trackMentions } from '../lib/mentions.ts';
import type { Init } from '../lib/protocol.ts';
import { embedExtensions } from '../model/extensions.ts';
import { useSessionReports, useStateReports } from '../model/reports.ts';
import { createEmbedSession } from '../model/session.ts';

export function EmbeddedEditor({ host, init }: { host: Host; init: Init }) {
  const [session] = useState(() => createEmbedSession(host, init.documentId, init.user));
  const [mentions] = useState(() => trackMentions(host));
  const names = useMemo(
    () => new Map(init.people?.map((person) => [person.id, person.name])),
    [init.people],
  );
  useEffect(() => session.open(), [session]);

  const editor = useEditor(
    {
      extensions: embedExtensions({
        session,
        placeholder: init.placeholder ?? 'Write something…',
        nameOf: (id) => names.get(id),
        onMention: mentions.update,
        openLink: (url) => host.post({ type: 'openLink', url }),
      }),
      editable: init.editable,
      editorProps: {
        attributes: {
          'aria-label': 'Page content',
          class: 'rich-text document-content min-h-dvh px-4 pt-4 pb-[40vh] outline-none',
        },
      },
    },
    [session],
  );

  useEffect(() => {
    editor?.setEditable(init.editable);
  }, [editor, init.editable]);

  useEffect(() => {
    if (!editor) return;
    return host.listen((message) => {
      if (message.type !== 'insertMention' || !mentions.insert(message.user))
        runCommand(editor, message);
    });
  }, [host, editor, mentions]);

  useStateReports(host, editor);
  useSessionReports(host, session);

  return editor && <EditorContent editor={editor} />;
}
