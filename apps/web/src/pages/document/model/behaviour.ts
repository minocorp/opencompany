import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { imagesIn, insertImages } from './images.ts';

export function documentBehaviour({
  workspaceId,
  documentId,
  openLink,
}: {
  workspaceId: string;
  documentId: string;
  openLink: (href: string) => void;
}) {
  return Extension.create({
    name: 'documentBehaviour',
    addProseMirrorPlugins() {
      const editor = this.editor;
      const target = { workspaceId, documentId };
      return [
        new Plugin({
          key: new PluginKey('documentBehaviour'),
          props: {
            handlePaste: (_view, event) => {
              const images = imagesIn(event.clipboardData?.files);
              if (images.length === 0) return false;
              void insertImages(editor, images, target);
              return true;
            },
            handleDrop: (view, event) => {
              const images = imagesIn(event.dataTransfer?.files);
              if (images.length === 0) return false;
              const position = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
              void insertImages(editor, images, target, position);
              return true;
            },
            handleClick: (_view, _position, event) => {
              const link = (event.target as HTMLElement | null)?.closest('a[href]');
              const href = link?.getAttribute('href');
              if (!href || !editor.view.state.selection.empty) return false;
              openLink(href);
              return true;
            },
          },
        }),
      ];
    },
  });
}
