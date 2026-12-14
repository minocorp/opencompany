import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { imagesIn, insertImages, type ImageTarget } from './images.ts';

export function editorBehaviour({
  openLink,
  images,
}: {
  openLink: (href: string) => void;
  images: ImageTarget | undefined;
}) {
  return Extension.create({
    name: 'editorBehaviour',
    addProseMirrorPlugins() {
      const editor = this.editor;
      return [
        new Plugin({
          key: new PluginKey('editorBehaviour'),
          props: {
            handlePaste: (_view, event) => {
              const found = imagesIn(event.clipboardData?.files);
              if (!images || found.length === 0) return false;
              void insertImages(editor, found, images);
              return true;
            },
            handleDrop: (view, event) => {
              const found = imagesIn(event.dataTransfer?.files);
              if (!images || found.length === 0) return false;
              const position = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
              void insertImages(editor, found, images, position);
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
