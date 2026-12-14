import type { Editor } from '@tiptap/core';
import { toast } from 'sonner';
import { client, errorMessage } from '@/shared/api';

export type ImageTarget = { workspaceId: string; documentId: string };

async function sizeOf(file: File) {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return {};
  }
}

export const imagesIn = (files: FileList | null | undefined) =>
  [...(files ?? [])].filter((file) => file.type.startsWith('image/'));

export async function insertImages(
  editor: Editor,
  files: File[],
  target: ImageTarget,
  position?: number,
) {
  for (const file of files) {
    try {
      const uploaded = await client.files.upload({ ...target, file, ...(await sizeOf(file)) });
      const image = {
        type: 'image',
        attrs: {
          src: `/files/${uploaded.id}/${encodeURIComponent(uploaded.name)}`,
          alt: uploaded.name,
        },
      };
      const chain = editor.chain().focus();
      (position === undefined
        ? chain.insertContent(image)
        : chain.insertContentAt(position, image)
      ).run();
    } catch (error) {
      toast.error(`Couldn’t upload ${file.name}: ${errorMessage(error)}`);
    }
  }
}

export function pickImages(editor: Editor, target: ImageTarget) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.multiple = true;
  input.addEventListener('change', () => {
    const images = imagesIn(input.files);
    if (images.length > 0) void insertImages(editor, images, target);
  });
  input.click();
}
