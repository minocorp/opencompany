import { useEffect, useState } from 'react';
import { applyAppearance, systemScheme } from '../lib/appearance.ts';
import { connectHost } from '../lib/host.ts';
import { protocol, type Init } from '../lib/protocol.ts';
import { EmbeddedEditor } from './embedded-editor.tsx';

const host = connectHost();

applyAppearance({ scheme: systemScheme(), textSize: 16 });

export function EditorEmbedPage() {
  const [init, setInit] = useState<Init | null>(null);

  useEffect(
    () =>
      host.listen((message) => {
        if (message.type === 'appearance') applyAppearance(message);
        if (message.type !== 'init') return;
        applyAppearance(message.appearance);
        setInit(message);
      }),
    [],
  );

  useEffect(() => {
    host.post({ type: 'ready', version: protocol });
  }, []);

  if (!init) return null;
  return <EmbeddedEditor key={`${init.documentId}:${init.user.id}`} host={host} init={init} />;
}
